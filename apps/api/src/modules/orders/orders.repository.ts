import type { OrderStatus } from '@baladna/shared'
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { orderItems, orders, tables } from '../../db/schema'

export type OrderRow = typeof orders.$inferSelect
export type NewOrderRow = typeof orders.$inferInsert
export type NewOrderItemRow = Omit<typeof orderItems.$inferInsert, 'orderId'>
export type OrderWithLines = OrderRow & {
  items: (typeof orderItems.$inferSelect)[]
  table: typeof tables.$inferSelect | null
}

/** Items with their category, variants and addons, for server-side pricing. */
export function findItemsForPricing(db: Db, itemIds: string[]) {
  return db.query.items.findMany({
    where: (i, { inArray }) => inArray(i.id, itemIds),
    with: { category: true, variants: true, addons: true },
  })
}

export async function findActiveTableByToken(db: Db, token: string) {
  const [row] = await db
    .select()
    .from(tables)
    .where(and(eq(tables.qrToken, token), eq(tables.isActive, true)))
    .limit(1)
  return row ?? null
}

/**
 * Inserts the order and its lines in one transaction. The short code is the next number of the
 * Gaza business day (`B-001`, `B-002`, ...), allocated under an advisory lock so two concurrent
 * orders never get the same code.
 */
export async function insertOrder(
  db: Db,
  order: Omit<NewOrderRow, 'code'>,
  lines: NewOrderItemRow[],
): Promise<OrderRow> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('orders.code'))`)
    const [{ n }] = (await tx.execute(
      sql`select coalesce(max(substring(code from 3)::int), 0) + 1 as n from ${orders} where business_date = ${order.businessDate}`,
    )) as unknown as [{ n: number }]
    const code = `B-${String(n).padStart(3, '0')}`
    const [row] = await tx
      .insert(orders)
      .values({ ...order, code })
      .returning()
    await tx.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: row!.id })))
    return row!
  })
}

/** Latest order with this code (codes repeat across days), optionally pinned to its access token. */
export async function findOrderByCode(db: Db, code: string, accessToken?: string): Promise<OrderWithLines | null> {
  const row = await db.query.orders.findFirst({
    where: accessToken ? and(eq(orders.code, code), eq(orders.accessToken, accessToken)) : eq(orders.code, code),
    orderBy: [desc(orders.createdAt)],
    with: { items: true, table: true },
  })
  return (row as OrderWithLines | undefined) ?? null
}

export async function findOrderById(db: Db, id: string): Promise<OrderWithLines | null> {
  const row = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { items: true, table: true } })
  return (row as OrderWithLines | undefined) ?? null
}

/**
 * Compare-and-set update: only applies when the order is still in one of `from`. Returns null when
 * another request changed it first, so callers never apply a transition from a stale state.
 */
export async function updateOrderIfStatus(
  db: Db,
  id: string,
  from: readonly OrderStatus[],
  patch: Partial<NewOrderRow>,
): Promise<OrderRow | null> {
  const [row] = await db
    .update(orders)
    .set(patch)
    .where(and(eq(orders.id, id), inArray(orders.status, [...from])))
    .returning()
  return row ?? null
}

/** pending_payment orders whose payment deadline has passed → expired. Returns their ids. */
export async function expireOverdueOrders(db: Db, now: Date): Promise<string[]> {
  const rows = await db
    .update(orders)
    .set({ status: 'expired', expiredAt: now })
    .where(and(eq(orders.status, 'pending_payment'), lt(orders.paymentDeadline, now)))
    .returning({ id: orders.id })
  return rows.map((r) => r.id)
}
