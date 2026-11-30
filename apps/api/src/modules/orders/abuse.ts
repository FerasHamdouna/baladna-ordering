import type { OrderStatus } from '@baladna/shared'
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { blockedClients, orders } from '../../db/schema'
import { HttpError } from '../../errors'

/**
 * Fake-order protection. Unpaid orders never reach the kitchen (the cashier confirms every
 * payment), so a prankster can only clutter the cashier's board. Three limits keep that small:
 * - at most MAX_OPEN_ORDERS unpaid orders at once per phone number and per device;
 * - the cashier's «طلب وهمي» blocks that phone and device for BLOCK_HOURS;
 * - the per-IP rate limit on POST /orders (rate-limit.ts).
 */
export const MAX_OPEN_ORDERS = 3
export const BLOCK_HOURS = 24
/** Placed but not paid (or not yet confirmed as paid). */
export const OPEN_STATUSES: OrderStatus[] = ['pending_payment', 'payment_submitted']

/** The browser's random id from `x-device-id`; anything else is ignored. */
export function cleanDeviceId(raw: unknown): string | null {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(raw) ? raw : null
}

type Who = { phone: string | null; deviceId: string | null }

function sameClient(who: Who) {
  const conds = []
  if (who.phone) conds.push(eq(orders.phone, who.phone))
  if (who.deviceId) conds.push(eq(orders.deviceId, who.deviceId))
  return conds.length ? or(...conds) : undefined
}

export async function assertMayOrder(db: Db, now: Date, who: Who) {
  const keys = [
    ...(who.phone ? [and(eq(blockedClients.kind, 'phone'), eq(blockedClients.value, who.phone))] : []),
    ...(who.deviceId ? [and(eq(blockedClients.kind, 'device'), eq(blockedClients.value, who.deviceId))] : []),
  ]
  if (keys.length) {
    const [blocked] = await db
      .select({ id: blockedClients.id })
      .from(blockedClients)
      .where(and(gt(blockedClients.until, now), or(...keys)))
      .limit(1)
    if (blocked) {
      throw new HttpError(403, 'client_blocked', 'ما بنقدر نستقبل طلبات من هالرقم أو الجهاز هلأ. تواصل مع المطعم')
    }
  }

  const client = sameClient(who)
  if (!client) return
  const open = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(client, inArray(orders.status, OPEN_STATUSES), isNull(orders.spamAt)))
    .limit(MAX_OPEN_ORDERS)
  if (open.length >= MAX_OPEN_ORDERS) {
    throw new HttpError(
      429,
      'too_many_open_orders',
      `عندك ${MAX_OPEN_ORDERS} طلبات لسا ما اندفعت. ادفع واحد منهم أو استنى لحد ما تخلص مهلتها، وبعدين اطلب`,
    )
  }
}

/** Every unpaid order of the same phone or device, the given one included. */
export async function findOpenOrdersOf(db: Db, who: Who): Promise<string[]> {
  const client = sameClient(who)
  if (!client) return []
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(client, inArray(orders.status, [...OPEN_STATUSES, 'rejected']), isNull(orders.spamAt)))
  return rows.map((r) => r.id)
}

export async function blockClient(db: Db, now: Date, who: Who, orderCode: string) {
  const until = new Date(now.getTime() + BLOCK_HOURS * 3_600_000)
  const rows = [
    ...(who.phone ? [{ kind: 'phone', value: who.phone }] : []),
    ...(who.deviceId ? [{ kind: 'device', value: who.deviceId }] : []),
  ]
  if (rows.length) await db.insert(blockedClients).values(rows.map((r) => ({ ...r, until, orderCode })))
}

export const SPAM_ERROR = () => new HttpError(409, 'order_spam', 'هالطلب انلغى من المطعم')
