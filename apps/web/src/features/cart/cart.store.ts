'use client'

import { useSyncExternalStore } from 'react'

/**
 * Client cart, persisted to localStorage. A line is one item + variant + addons + note;
 * adding the same combination again bumps its qty. Prices are snapshotted at add time;
 * the API re-prices on checkout.
 */
export type CartLine = {
  key: string
  itemId: string
  nameAr: string
  variantId: string
  variantLabel: string
  /** Variant price + addons, per unit. */
  unitPrice: number
  addons: Array<{ id: string; name: string; price: number }>
  note: string
  qty: number
}

const STORAGE_KEY = 'baladna.cart.v1'
const MAX_QTY = 50
const EMPTY: CartLine[] = []

let lines: CartLine[] = EMPTY
let loaded = false
const listeners = new Set<() => void>()

function load() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    lines = Array.isArray(parsed) ? (parsed as CartLine[]).filter((l) => l && typeof l.key === 'string') : EMPTY
  } catch {
    lines = EMPTY
  }
}

function commit(next: CartLine[]) {
  lines = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Private mode / quota: the cart still works for this tab.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return
    loaded = false
    load()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function getSnapshot() {
  load()
  return lines
}

const getServerSnapshot = () => EMPTY

export function lineKey(itemId: string, variantId: string, addonIds: string[], note: string) {
  return [itemId, variantId, [...addonIds].sort().join('+'), note.trim()].join('|')
}

export const cart = {
  /** Lines in the cart right now (read outside React, e.g. before a redirect). */
  lines(): CartLine[] {
    load()
    return lines
  },
  add(line: Omit<CartLine, 'key'>) {
    load()
    const key = lineKey(
      line.itemId,
      line.variantId,
      line.addons.map((a) => a.id),
      line.note,
    )
    const existing = lines.find((l) => l.key === key)
    commit(
      existing
        ? lines.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l))
        : [...lines, { ...line, note: line.note.trim(), key }],
    )
  },
  setQty(key: string, qty: number) {
    load()
    commit(
      qty <= 0
        ? lines.filter((l) => l.key !== key)
        : lines.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, qty) } : l)),
    )
  },
  remove(key: string) {
    load()
    commit(lines.filter((l) => l.key !== key))
  },
  clear() {
    commit(EMPTY)
  },
}

export const MAX_LINE_QTY = MAX_QTY

export function useCart() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const count = current.reduce((n, l) => n + l.qty, 0)
  const total = current.reduce((n, l) => n + l.qty * l.unitPrice, 0)
  return { lines: current, count, total }
}
