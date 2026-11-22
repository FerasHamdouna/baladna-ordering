'use client'

import { SOCKET_EVENTS, type OrderPublic, type OrderStatus } from '@baladna/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { api, API_URL, ApiRequestError } from '@/lib/api'

/** Final states: nothing will change any more, so stop listening. */
const FINAL: ReadonlySet<OrderStatus> = new Set(['expired', 'closed'])
/** Poll while the socket is down (weak network, blocked websocket). */
const POLL_OFFLINE_MS = 5_000
/** Slow safety-net poll while connected: covers changes that were not pushed (e.g. staff edits). */
const POLL_ONLINE_MS = 20_000

export type LiveOrder = {
  order: OrderPublic | null
  /** Arabic message when the order can't be loaded. */
  error: string | null
  notFound: boolean
  /** Socket.IO connected and joined to `order:<code>`. */
  live: boolean
  /** Replace the order with a fresher copy (e.g. the response of a POST). */
  accept: (order: OrderPublic) => void
  refetch: () => void
}

/**
 * Loads `GET /orders/:code` and keeps it fresh: Socket.IO room `order:<code>` (`order:updated`),
 * a refetch on every (re)connect and whenever the tab becomes visible again, and polling as a fallback.
 * Updates older than what we already show are ignored, and so are updates for another day's order
 * with the same code (codes restart daily).
 */
export function useLiveOrder(code: string, token: string | undefined): LiveOrder {
  const [order, setOrder] = useState<OrderPublic | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [live, setLive] = useState(false)
  const current = useRef<OrderPublic | null>(null)
  const inflight = useRef(false)

  const accept = useCallback((next: OrderPublic) => {
    const prev = current.current
    if (prev && next.timestamps.createdAt !== prev.timestamps.createdAt) return
    current.current = next
    setOrder(next)
    setError(null)
  }, [])

  const refetch = useCallback(async () => {
    if (inflight.current) return
    inflight.current = true
    try {
      const fresh = await api.getOrder(code, token)
      current.current = null // a pinned fetch is the source of truth, even across days
      accept(fresh)
      setNotFound(false)
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 404) setNotFound(true)
      else if (!current.current) setError(e instanceof Error ? e.message : 'صار خلل.')
    } finally {
      inflight.current = false
    }
  }, [accept, code, token])

  const status = order?.status
  const final = status ? FINAL.has(status) : false

  // First load.
  useEffect(() => {
    const t = setTimeout(() => void refetch(), 0)
    return () => clearTimeout(t)
  }, [refetch])

  // Socket + polling + visibility, until the order reaches a final state.
  useEffect(() => {
    if (final) return
    let socket: Socket | null = null
    let stopped = false
    let connected = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(
        () => {
          if (document.visibilityState === 'visible') void refetch()
          schedule()
        },
        connected ? POLL_ONLINE_MS : POLL_OFFLINE_MS,
      )
    }
    schedule()

    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)

    import('socket.io-client')
      .then(({ io }) => {
        if (stopped) return
        socket = io(API_URL, { transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 })
        socket.on('connect', async () => {
          try {
            const res = (await socket!.timeout(8_000).emitWithAck(SOCKET_EVENTS.orderJoin, { code })) as {
              ok: boolean
            }
            if (!res.ok) return
            connected = true
            setLive(true)
            schedule()
            // Anything that changed while we were offline is not replayed: fetch it.
            void refetch()
          } catch {
            // ack timeout on a weak line: polling keeps going
          }
        })
        socket.on('disconnect', () => {
          connected = false
          setLive(false)
          schedule()
        })
        socket.on(SOCKET_EVENTS.orderUpdated, (o: OrderPublic) => {
          if (o?.code === code) accept(o)
        })
      })
      .catch(() => {
        // The chunk didn't load (offline): polling only.
      })

    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      if (socket) {
        socket.emit(SOCKET_EVENTS.orderLeave, { code })
        socket.disconnect()
      }
      setLive(false)
    }
  }, [accept, code, final, refetch])

  return { order, error, notFound, live, accept, refetch: () => void refetch() }
}
