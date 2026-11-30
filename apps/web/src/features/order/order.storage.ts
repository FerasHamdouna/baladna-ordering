'use client'

import type { OrderType, PaymentMethod } from '@baladna/shared'
import { useSyncExternalStore } from 'react'

/**
 * What the customer's device remembers about ordering (localStorage):
 * - recent orders: code + accessToken (needed to upload the receipt and tap "وصلت"), so tracking can
 *   be reopened from «تتبّع طلبي»;
 * - the table from the QR code they scanned (`/t/<token>`);
 * - the last payment wallet they picked;
 * - what they typed on the checkout page (so leaving it to scan a QR code loses nothing).
 */

export type RecentOrder = {
  code: string
  token: string
  type: OrderType
  total: number
  createdAt: string
}

export type TableSession = {
  token: string
  /** Only known when the QR link carries it (`/t/<token>?n=7`); the API returns it with the order. */
  number?: number
  scannedAt: string
}

const ORDERS_KEY = 'baladna.orders.v1'
const TABLE_KEY = 'baladna.table.v1'
const METHOD_KEY = 'baladna.paymethod.v1'
const DRAFT_KEY = 'baladna.checkout.v1'
/** A half-filled checkout is only worth restoring for a while. */
const DRAFT_TTL_MS = 3 * 60 * 60 * 1000
const MAX_ORDERS = 10
/** A table scan counts for one visit, not forever. */
const TABLE_TTL_MS = 6 * 60 * 60 * 1000

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode / quota: works for this tab only.
  }
}

/* ---------- tiny external store per key, so pages re-render on change (and across tabs) ---------- */

function createStore<T>(key: string, parse: (raw: unknown) => T, empty: T) {
  let value: T = empty
  let loaded = false
  const listeners = new Set<() => void>()
  const load = () => {
    if (loaded || typeof window === 'undefined') return
    loaded = true
    value = parse(read<unknown>(key, null))
  }
  return {
    get() {
      load()
      return value
    },
    set(next: T) {
      value = next
      loaded = true
      write(key, next)
      listeners.forEach((l) => l())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      const onStorage = (e: StorageEvent) => {
        if (e.key !== key) return
        loaded = false
        load()
        listener()
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', onStorage)
      }
    },
    empty,
  }
}

const NO_ORDERS: RecentOrder[] = []

const ordersStore = createStore<RecentOrder[]>(
  ORDERS_KEY,
  (raw) =>
    Array.isArray(raw)
      ? (raw as RecentOrder[]).filter((o) => o && typeof o.code === 'string' && typeof o.token === 'string')
      : NO_ORDERS,
  NO_ORDERS,
)

const tableStore = createStore<TableSession | null>(
  TABLE_KEY,
  (raw) => {
    const t = raw as TableSession | null
    if (!t || typeof t.token !== 'string') return null
    return Date.now() - Date.parse(t.scannedAt) < TABLE_TTL_MS ? t : null
  },
  null,
)

export const recentOrders = {
  all: () => ordersStore.get(),
  find: (code: string) => ordersStore.get().find((o) => o.code === code),
  add(order: RecentOrder) {
    const rest = ordersStore.get().filter((o) => !(o.code === order.code && o.token === order.token))
    ordersStore.set([order, ...rest].slice(0, MAX_ORDERS))
  },
  remove(code: string) {
    ordersStore.set(ordersStore.get().filter((o) => o.code !== code))
  },
}

export const tableSession = {
  get: () => tableStore.get(),
  set(token: string, number?: number) {
    tableStore.set({ token, number, scannedAt: new Date().toISOString() })
  },
  clear: () => tableStore.set(null),
}

export const lastPaymentMethod = {
  get(): PaymentMethod {
    if (typeof window === 'undefined') return 'bop'
    return read<string>(METHOD_KEY, 'bop') === 'palpay' ? 'palpay' : 'bop'
  },
  set: (m: PaymentMethod) => write(METHOD_KEY, m),
}

export function useRecentOrders() {
  return useSyncExternalStore(ordersStore.subscribe, ordersStore.get, () => NO_ORDERS)
}

export function useTableSession() {
  return useSyncExternalStore(tableStore.subscribe, tableStore.get, () => null)
}

/** False during SSR and the first client render, true after hydration (localStorage is readable). */
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  )
}
const noopSubscribe = () => () => {}

export type CheckoutDraft = {
  type: OrderType | null
  name: string
  phone: string
  pickup: string
  customTime: string
  note: string
}
type StoredDraft = CheckoutDraft & { savedAt: number }

export const checkoutDraft = {
  get(): CheckoutDraft | null {
    if (typeof window === 'undefined') return null
    const d = read<StoredDraft | null>(DRAFT_KEY, null)
    if (!d || typeof d.savedAt !== 'number' || Date.now() - d.savedAt > DRAFT_TTL_MS) return null
    return d
  },
  set: (d: CheckoutDraft) => write(DRAFT_KEY, { ...d, savedAt: Date.now() } satisfies StoredDraft),
  clear: () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY)
    } catch {
      // storage blocked: nothing to clear
    }
  },
}
