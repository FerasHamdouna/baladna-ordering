import { KitchenBoard, KitchenOrder, STAFF_ACTION_PATH, STAFF_SOCKET_EVENTS, StaffOrder } from '@baladna/shared'
import type { Socket } from 'socket.io-client'
import { API_URL } from '@/lib/api'
import { staffRequest } from '../session'

export type KitchenAction = 'start' | 'ready'

export type KitchenEvents = {
  /** An order on the screen changed (socket `order:updated`, `KitchenOrder` shape). */
  order: (o: KitchenOrder) => void
  live: (connected: boolean) => void
  /** The connection came back: events sent while offline are lost, refetch. */
  resync: () => void
  unauthorized: () => void
}

/** `apps/api` kitchen routes + the `staff:kitchen` Socket.IO room (same pattern as the cashier). */
export function createKitchenSource(token: string) {
  return {
    loadBoard: () => staffRequest('/staff/kitchen', KitchenBoard, { token }),
    act: (code: string, action: KitchenAction, opts?: { keepalive?: boolean }) =>
      staffRequest(`/staff/orders/${encodeURIComponent(code)}/${STAFF_ACTION_PATH[action]}`, StaffOrder, {
        token,
        method: 'POST',
        body: {},
        keepalive: opts?.keepalive,
      }),
    subscribe(on: KitchenEvents) {
      let socket: Socket | null = null
      let stopped = false
      let everConnected = false
      import('socket.io-client')
        .then(({ io }) => {
          if (stopped) return
          socket = io(API_URL, {
            auth: { token, board: 'kitchen' },
            withCredentials: true,
            transports: ['websocket', 'polling'],
            reconnectionDelayMax: 10_000,
          })
          socket.on('connect', () => {
            on.live(true)
            if (everConnected) on.resync()
            everConnected = true
          })
          socket.on('disconnect', () => on.live(false))
          socket.on('connect_error', (err) => {
            on.live(false)
            if (err?.message === 'unauthorized') on.unauthorized()
          })
          socket.on(STAFF_SOCKET_EVENTS.orderUpdated, (raw: unknown) => {
            const o = KitchenOrder.safeParse(raw)
            if (o.success) on.order(o.data)
          })
        })
        .catch(() => on.live(false))
      return () => {
        stopped = true
        socket?.disconnect()
      }
    },
  }
}

export type KitchenSource = ReturnType<typeof createKitchenSource>
