import type { Server as HttpServer } from 'node:http'
import { ORDER_ROOM, type OrderPublic, SOCKET_EVENTS } from '@baladna/shared'
import { Server } from 'socket.io'

/**
 * Socket.IO on the same HTTP server as Fastify (path `/socket.io`).
 *
 * Customer tracking: emit `order:join` `{ code }` → the socket joins room `order:<code>` and the ack
 * carries the current `OrderPublic`. From then on the server emits `order:updated` (OrderPublic) on
 * every change. Socket.IO reconnects by itself, but rooms are per connection: on every `connect`
 * (including reconnects) the client must emit `order:join` again and use the ack (or
 * `GET /orders/:code`) as the source of truth, because updates sent while offline are not replayed.
 *
 * TODO(staff): `staff:cashier` / `staff:kitchen` rooms, behind staff auth.
 */
export function createRealtime(
  httpServer: HttpServer,
  opts: { corsOrigin: string[]; getOrder: (code: string) => Promise<OrderPublic | null> },
) {
  const io = new Server(httpServer, {
    cors: { origin: opts.corsOrigin, methods: ['GET', 'POST'] },
    // Weak networks: tolerate slow pongs before declaring the connection dead.
    pingInterval: 25_000,
    pingTimeout: 30_000,
    serveClient: false,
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
    publishOrder(order: OrderPublic) {
      io.to(ORDER_ROOM(order.code)).emit(SOCKET_EVENTS.orderUpdated, order)
    },
    /** Drop live connections so the HTTP server can close. */
    close() {
      io.disconnectSockets(true)
      io.engine.close()
    },
  }
}
export type Realtime = ReturnType<typeof createRealtime>
