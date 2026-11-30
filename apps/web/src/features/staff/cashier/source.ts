import type { CashierBoard, StaffOrder, StaffOrderAction, TableCall } from '@baladna/shared'

/** What the cashier board needs from "the restaurant": the real API, or the in-memory demo. */
export type CashierEvents = {
  /** New or changed order (socket `order:new` / `order:updated`). */
  order: (o: StaffOrder) => void
  callNew: (c: TableCall) => void
  callResolved: (c: TableCall) => void
  /** Socket connected / dropped. */
  live: (connected: boolean) => void
  /** The connection just came back: anything sent while offline is lost, refetch. */
  resync: () => void
  /** Session rejected (401): back to the PIN screen. */
  unauthorized: () => void
}

export type CashierAction = Extract<
  StaffOrderAction,
  'confirm_payment' | 'reject_payment' | 'arrived' | 'handover' | 'record_payment' | 'mark_spam'
>

export interface CashierSource {
  readonly kind: 'api' | 'mock'
  loadBoard(): Promise<CashierBoard>
  loadCalls(): Promise<TableCall[]>
  act(code: string, action: CashierAction, body?: unknown, opts?: { keepalive?: boolean }): Promise<StaffOrder>
  resolveCall(id: string): Promise<TableCall>
  /** Dine-in "pay after eating" switch (off when the restaurant is busy). */
  getPayLater(): Promise<boolean>
  setPayLater(enabled: boolean): Promise<boolean>
  /** Turns an order's `receiptUrl` into something an <img> can load. */
  receiptSrc(url: string): string
  subscribe(on: CashierEvents): () => void
  /** Demo only: the customer places a new order (with a receipt or not yet). */
  demoNewOrder?(withReceipt: boolean): void
  /** Demo only: the customer uploads a receipt for a waiting order. */
  demoUpload?(code: string): void
}
