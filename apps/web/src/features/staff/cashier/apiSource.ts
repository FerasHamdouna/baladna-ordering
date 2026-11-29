import {
  CashierBoard,
  PayLaterSetting,
  STAFF_ACTION_PATH,
  STAFF_SOCKET_EVENTS,
  StaffOrder,
  TableCall,
} from '@baladna/shared'
import type { Socket } from 'socket.io-client'
import { API_URL } from '@/lib/api'
import { staffRequest } from '../session'
import type { CashierSource } from './source'

const TableCallList = {
  parse(data: unknown): TableCall[] {
    if (!Array.isArray(data)) throw new Error('expected an array')
    return data.map((c) => TableCall.parse(c))
  },
}

/** The real thing: `apps/api` staff routes + the `staff:cashier` Socket.IO room. */
export function createApiSource(token: string): CashierSource {
  return {
    kind: 'api',
    loadBoard: () => staffRequest('/staff/orders/board', CashierBoard, { token }),
    loadCalls: () => staffRequest('/staff/table-calls', TableCallList, { token }),
    act: (code, action, body, opts) =>
      staffRequest(`/staff/orders/${encodeURIComponent(code)}/${STAFF_ACTION_PATH[action]}`, StaffOrder, {
        token,
        method: 'POST',
        body: body ?? {},
        keepalive: opts?.keepalive,
      }),
    resolveCall: (id) =>
      staffRequest(`/staff/table-calls/${encodeURIComponent(id)}/resolve`, TableCall, {
        token,
        method: 'POST',
        body: {},
      }),
    getPayLater: () => staffRequest('/staff/settings/pay-later', PayLaterSetting, { token }).then((r) => r.enabled),
    setPayLater: (enabled) =>
      staffRequest('/staff/settings/pay-later', PayLaterSetting, { token, method: 'POST', body: { enabled } }).then(
        (r) => r.enabled,
      ),
    receiptSrc: (url) => (/^(https?:|data:|blob:)/.test(url) ? url : `${API_URL}${url}`),
    subscribe(on) {
      let socket: Socket | null = null
      let stopped = false
      let everConnected = false
      import('socket.io-client')
        .then(({ io }) => {
          if (stopped) return
          socket = io(API_URL, {
            auth: { token, board: 'cashier' },
            withCredentials: true,
            transports: ['websocket', 'polling'],
            reconnectionDelayMax: 10_000,
          })
          socket.on('connect', () => {
            on.live(true)
            // The server re-joins the room; whatever changed while we were away is not replayed.
            if (everConnected) on.resync()
            everConnected = true
          })
          socket.on('disconnect', () => on.live(false))
          socket.on('connect_error', (err) => {
            on.live(false)
            if (err?.message === 'unauthorized') on.unauthorized()
          })
          const onOrder = (raw: unknown) => {
            const o = StaffOrder.safeParse(raw)
            if (o.success) on.order(o.data)
          }
          socket.on(STAFF_SOCKET_EVENTS.orderNew, onOrder)
          socket.on(STAFF_SOCKET_EVENTS.orderUpdated, onOrder)
          socket.on(STAFF_SOCKET_EVENTS.tableCallNew, (raw: unknown) => {
            const c = TableCall.safeParse(raw)
            if (c.success) on.callNew(c.data)
          })
          socket.on(STAFF_SOCKET_EVENTS.tableCallResolved, (raw: unknown) => {
            const c = TableCall.safeParse(raw)
            if (c.success) on.callResolved(c.data)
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
