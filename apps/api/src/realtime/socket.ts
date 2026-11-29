import type { Server as HttpServer } from 'node:http'
import {
  ORDER_ROOM,
  type OrderPublic,
  SOCKET_EVENTS,
  STAFF_ROOMS,
  STAFF_SOCKET_EVENTS,
  type StaffMe,
  StaffSocketAuth,
} from '@baladna/shared'
import { Server } from 'socket.io'
import { sessionTokenOf } from '../modules/staff/auth'

/**
 * Socket.IO on the same HTTP server as Fastify (path `/socket.io`).
 *
 * Customer tracking: emit `order:join` `{ code }` → the socket joins room `order:<code>` and the ack
 * carries the current `OrderPublic`. From then on the server emits `order:updated` (OrderPublic) on
 * every change. Socket.IO reconnects by itself, but rooms are per connection: on every `connect`
 * (including reconnects) the client must emit `order:join` again and use the ack (or
 * `GET /orders/:code`) as the source of truth, because updates sent while offline are not replayed.
 *
 * Staff: connect with `auth: { token }` (from `POST /staff/login`) or the session cookie
 * (`withCredentials: true`). The handshake is verified (a bad token is refused with
 * `connect_error` "unauthorized"); cashiers join `staff:cashier`, kitchen `staff:kitchen`, admins
 * the board named in `auth.board` (default cashier). Rooms are re-joined on every reconnect by
 * the server itself; refetch the board on `connect` to catch up. A staff socket should not also
 * `order:join`: both rooms use the `order:updated` event name with different payloads.
 */
export function createRealtime(
  httpServer: HttpServer,
  opts: {
    corsOrigin: (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => void
    getOrder: (code: string) => Promise<OrderPublic | null>
    authenticateStaff: (token: string | undefined) => Promise<StaffMe | null>
  },
) {
  const io = new Server(httpServer, {
    cors: { origin: opts.corsOrigin, methods: ['GET', 'POST'], credentials: true },
    // Weak networks: tolerate slow pongs before declaring the connection dead.
    pingInterval: 25_000,
    pingTimeout: 30_000,
    serveClient: false,
  })

  // Staff handshake. Customer sockets send no token and pass straight through.
  io.use(async (socket, next) => {
    const auth = StaffSocketAuth.safeParse(socket.handshake.auth ?? {})
    const explicit = auth.success ? auth.data.token : undefined
    const token = explicit ?? sessionTokenOf(socket.handshake.headers as Record<string, string>)?.token
    if (!token) return next()
    try {
      const staff = await opts.authenticateStaff(token)
      if (!staff) {
        // A stale cookie must not stop a customer page from tracking; only an explicit token fails.
        return explicit ? next(new Error('unauthorized')) : next()
      }
      socket.data.staff = staff
      const board = staff.role === 'admin' ? (auth.success && auth.data.board) || 'cashier' : staff.role
      await socket.join(board === 'kitchen' ? STAFF_ROOMS.kitchen : STAFF_ROOMS.cashier)
      next()
    } catch {
      next(new Error('internal_error'))
    }
  })

  io.on('connection', (socket) => {
    socket.on(SOCKET_EVENTS.orderJoin, async (payload: unknown, ack?: (res: unknown) => void) => {
      const code = typeof (payload as { code?: unknown })?.code === 'string' ? (payload as { code: string }).code : ''
      const normalized = code.trim().toUpperCase()
      if (!/^B-\d{3,6}$/.test(normalized)) return ack?.({ ok: false, error: 'order_not_found' })
      try {
        const order = await opts.getOrder(normalized)
        if (!order) return ack?.({ ok: false, error: 'order_not_found' })
        await socket.join(ORDER_ROOM(normalized))
        ack?.({ ok: true, order })
      } catch {
        ack?.({ ok: false, error: 'internal_error' })
      }
    })
    socket.on(SOCKET_EVENTS.orderLeave, (payload: unknown) => {
      const code = (payload as { code?: unknown })?.code
      if (typeof code === 'string') void socket.leave(ORDER_ROOM(code.trim().toUpperCase()))
    })
  })

  return {
    io,
    /** Customer room `order:<code>`: `order:updated` with the public view. */
    publishOrder(order: OrderPublic) {
      io.to(ORDER_ROOM(order.code)).emit(SOCKET_EVENTS.orderUpdated, order)
    },
    /** Emits to one staff room. */
    publishStaff(
      room: keyof typeof STAFF_ROOMS,
      event: (typeof STAFF_SOCKET_EVENTS)[keyof typeof STAFF_SOCKET_EVENTS],
      payload: unknown,
    ) {
      io.to(STAFF_ROOMS[room]).emit(event, payload)
    },
    /** Close every live socket of one staff member (their sessions were just ended by an admin). */
    disconnectStaff(staffId: string) {
      for (const socket of io.sockets.sockets.values()) {
        if ((socket.data.staff as StaffMe | undefined)?.id === staffId) socket.disconnect(true)
      }
    },
    /** Drop live connections so the HTTP server can close. */
    close() {
      io.disconnectSockets(true)
      io.engine.close()
    },
  }
}
export type Realtime = ReturnType<typeof createRealtime>
