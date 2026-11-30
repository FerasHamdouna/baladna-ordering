import {
  canTransition,
  type CashierBoard,
  type CashierColumn,
  type KitchenBoard,
  KitchenOrder,
  ORDER_STATUS_LABEL_AR,
  type OrderStatus,
  type PaidVia,
  type StaffArrivedInput,
  StaffOrder,
  type StaffOrderAction,
} from '@baladna/shared'
import { and, asc, eq, gt, inArray, or } from 'drizzle-orm'
import type { Config } from '../../config'
import type { Db } from '../../db/client'
import { orders, tables } from '../../db/schema'
import { HttpError } from '../../errors'
import { signReceiptPath } from '../../storage/signed-url'
import { businessDate } from '../../time'
import {
  findOrderByCode,
  findOrderById,
  type NewOrderRow,
  type OrderWithLines,
  updateOrderIfStatus,
} from '../orders/orders.repository'
import { blockClient, findOpenOrdersOf } from '../orders/abuse'
import { type OrderDeps, toOrderPublic } from '../orders/orders.service'

export interface StaffOrderDeps extends OrderDeps {
  config: Pick<Config, 'RECEIPT_URL_SECRET' | 'RECEIPT_URL_TTL_SEC'>
}

/** Active orders older than this drop off the board (yesterday's leftovers). */
const ACTIVE_WINDOW_MS = 24 * 3600_000
/** Closed / expired orders stay in the board's `recent` column this long. */
const RECENT_WINDOW_MS = 3 * 3600_000
const RECENT_LIMIT = 30

const KITCHEN_STATUSES: readonly OrderStatus[] = ['confirmed', 'preparing', 'ready']
const ACTIVE_STATUSES: readonly OrderStatus[] = [
  'pending_payment',
  'payment_submitted',
  'rejected',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'picked_up',
]
/** Preorder states in which the customer (or the cashier for them) may record "arrived". */
const ARRIVABLE: readonly OrderStatus[] = ['payment_submitted', 'confirmed']

const iso = (d: Date | null) => (d ? d.toISOString() : null)

/** On the kitchen screen: paid, not handed over, and (for a preorder) the customer is here. */
export function isInKitchen(o: Pick<OrderWithLines, 'status' | 'type' | 'arrivedAt'>): boolean {
  return KITCHEN_STATUSES.includes(o.status) && (o.type !== 'preorder' || o.arrivedAt !== null)
}

/** What can be done to the order now (role checks happen in the routes). */
/** Pay-after-eating order the cashier can still take the money for. */
/** Not paid yet: the cashier can still call it fake. */
const SPAMMABLE: readonly OrderStatus[] = ['pending_payment', 'payment_submitted', 'rejected']
const PAYABLE: readonly OrderStatus[] = ['confirmed', 'preparing', 'ready', 'served']
const owesPayment = (o: Partial<Pick<OrderWithLines, 'payLater' | 'paidAt'>>) => !!o.payLater && !o.paidAt

export function availableActions(
  o: Pick<OrderWithLines, 'status' | 'type' | 'arrivedAt'> &
    Partial<Pick<OrderWithLines, 'payLater' | 'paidAt' | 'spamAt'>>,
): StaffOrderAction[] {
  const a: StaffOrderAction[] = []
  if (canTransition(o.status, 'confirmed')) a.push('confirm_payment')
  if (canTransition(o.status, 'rejected')) a.push('reject_payment')
  if (o.type === 'preorder' && !o.arrivedAt && ARRIVABLE.includes(o.status)) a.push('arrived')
  if (canTransition(o.status, 'preparing') && isInKitchen(o)) a.push('start')
  if (canTransition(o.status, 'ready')) a.push('ready')
  if (o.status === 'ready') a.push('handover')
  if (owesPayment(o) && PAYABLE.includes(o.status)) a.push('record_payment')
  if (canTransition(o.status, 'closed') && !owesPayment(o)) a.push('close')
  if (!o.spamAt && SPAMMABLE.includes(o.status)) a.push('mark_spam')
  return a
}

export function toStaffOrder(o: OrderWithLines, config: StaffOrderDeps['config'], now = Date.now()): StaffOrder {
  const receipt = o.paymentProofUrl
    ? {
        url: signReceiptPath(o.paymentProofUrl, config.RECEIPT_URL_SECRET, config.RECEIPT_URL_TTL_SEC, now),
        exp: new Date(now + config.RECEIPT_URL_TTL_SEC * 1000).toISOString(),
      }
    : null
  return StaffOrder.parse({
    ...toOrderPublic(o),
    id: o.id,
    customerName: o.customerName,
    phone: o.phone,
    paymentSender: o.paymentSender,
    paymentRef: o.paymentRef,
    receiptUrl: receipt?.url ?? null,
    receiptUrlExpiresAt: receipt?.exp ?? null,
    isDemo: o.isDemo,
    inKitchen: isInKitchen(o),
    actions: availableActions(o),
  })
}

type StoredAddon = { name: string }

export function toKitchenOrder(o: OrderWithLines, now = Date.now()): KitchenOrder {
  return KitchenOrder.parse({
    code: o.code,
    type: o.type,
    status: o.status,
    statusLabel: ORDER_STATUS_LABEL_AR[o.status],
    tableNumber: o.table?.number ?? null,
    customerName: o.customerName,
    pickupTime: iso(o.pickupTime),
    note: o.note,
    items: o.items.map((l) => ({
      nameAr: l.itemNameAr,
      variantLabel: l.variantLabel,
      qty: l.qty,
      addons: (l.addonsJson as StoredAddon[]).map((a) => a.name),
      note: l.note,
    })),
    inKitchen: isInKitchen(o),
    confirmedAt: iso(o.confirmedAt),
    arrivedAt: iso(o.arrivedAt),
    preparingAt: iso(o.preparingAt),
    readyAt: iso(o.readyAt),
    minutesSinceConfirmed: o.confirmedAt ? Math.max(0, Math.floor((now - o.confirmedAt.getTime()) / 60_000)) : null,
  })
}

function columnOf(status: OrderStatus): CashierColumn {
  switch (status) {
    case 'served':
    case 'picked_up':
      return 'handed_over'
    case 'closed':
    case 'expired':
      return 'recent'
    default:
      return status
  }
}

export async function getCashierBoard(deps: StaffOrderDeps): Promise<CashierBoard> {
  const now = deps.now()
  // Order codes restart every business day, so the boards only show today's: an order left open
  // from yesterday could share a code with a new one and staff act on orders by code.
  const today = businessDate(now)
  const withLines = { items: true, table: true } as const
  const [active, recent] = await Promise.all([
    deps.db.query.orders.findMany({
      where: and(
        inArray(orders.status, [...ACTIVE_STATUSES]),
        eq(orders.businessDate, today),
        gt(orders.createdAt, new Date(now.getTime() - ACTIVE_WINDOW_MS)),
      ),
      orderBy: [asc(orders.createdAt)],
      with: withLines,
    }),
    deps.db.query.orders.findMany({
      where: and(
        eq(orders.businessDate, today),
        or(
          and(eq(orders.status, 'closed'), gt(orders.closedAt, new Date(now.getTime() - RECENT_WINDOW_MS))),
          and(eq(orders.status, 'expired'), gt(orders.expiredAt, new Date(now.getTime() - RECENT_WINDOW_MS))),
        ),
      ),
      orderBy: (o, { desc }) => [desc(o.createdAt)],
      limit: RECENT_LIMIT,
      with: withLines,
    }),
  ])

  const columns = Object.fromEntries(
    (
      [
        'pending_payment',
        'payment_submitted',
        'rejected',
        'confirmed',
        'preparing',
        'ready',
        'handed_over',
        'recent',
      ] as const
    ).map((c) => [c, [] as StaffOrder[]]),
  ) as CashierBoard['columns']

  for (const o of [...active, ...recent] as OrderWithLines[]) {
    // A pending order past its deadline is shown as expired even before the sweeper runs.
    const status = o.status === 'pending_payment' && o.paymentDeadline <= now ? 'expired' : o.status
    columns[columnOf(status)].push(toStaffOrder(o, deps.config, now.getTime()))
  }
  // Payments to verify: oldest first (first come, first served). Everything else: newest first.
  for (const c of Object.keys(columns) as CashierColumn[]) {
    if (c !== 'payment_submitted' && c !== 'recent') columns[c].reverse()
  }
  return { serverTime: now.toISOString(), columns }
}

export async function getKitchenBoard(deps: StaffOrderDeps): Promise<KitchenBoard> {
  const now = deps.now()
  const rows = (await deps.db.query.orders.findMany({
    where: and(
      inArray(orders.status, [...KITCHEN_STATUSES]),
      eq(orders.businessDate, businessDate(now)),
      gt(orders.createdAt, new Date(now.getTime() - ACTIVE_WINDOW_MS)),
    ),
    orderBy: [asc(orders.confirmedAt), asc(orders.createdAt)],
    with: { items: true, table: true },
  })) as OrderWithLines[]
  const board: KitchenBoard = { serverTime: now.toISOString(), confirmed: [], preparing: [], ready: [] }
  for (const o of rows) {
    if (!isInKitchen(o)) continue // preorder whose customer has not arrived yet
    board[o.status as 'confirmed' | 'preparing' | 'ready'].push(toKitchenOrder(o, now.getTime()))
  }
  return board
}

async function load(deps: StaffOrderDeps, code: string) {
  const o = await findOrderByCode(deps.db, code)
  if (!o) throw new HttpError(404, 'order_not_found', 'ما لقينا هالطلب')
  return o
}

const STATUS_STALE = () => new HttpError(409, 'invalid_status', 'حالة الطلب تغيرت، حدّث الشاشة')

/**
 * Moves an order to `to` through `canTransition`, with a compare-and-set on the current status so
 * two staff tapping at once cannot both apply. Publishes the change and returns the staff view.
 */
async function transition(
  deps: StaffOrderDeps,
  code: string,
  to: OrderStatus | ((o: OrderWithLines) => OrderStatus),
  patch: (now: Date) => Partial<NewOrderRow>,
  guard?: (o: OrderWithLines) => void,
): Promise<StaffOrder> {
  const o = await load(deps, code)
  guard?.(o)
  const target = typeof to === 'function' ? to(o) : to
  if (!canTransition(o.status, target)) {
    throw new HttpError(
      409,
      'invalid_transition',
      `ما بنقدر ننقل الطلب من «${ORDER_STATUS_LABEL_AR[o.status]}» إلى «${ORDER_STATUS_LABEL_AR[target]}»`,
      { from: o.status, to: target },
    )
  }
  const updated = await updateOrderIfStatus(deps.db, o.id, [o.status], { status: target, ...patch(deps.now()) })
  if (!updated) throw STATUS_STALE()
  const fresh = (await findOrderById(deps.db, o.id))!
  deps.publish(fresh, 'updated')
  return toStaffOrder(fresh, deps.config, deps.now().getTime())
}

/**
 * «طلب وهمي»: this order and every other unpaid order of the same phone or device are called off
 * (unpaid → expired, receipt waiting → rejected), and that phone and device can't order for a day.
 */
async function markSpam(deps: StaffOrderDeps, code: string, staffId: string): Promise<StaffOrder> {
  const o = await load(deps, code)
  if (o.spamAt || !SPAMMABLE.includes(o.status)) {
    throw new HttpError(409, 'invalid_status', 'هالطلب ما بينعلّم وهمي (انأكد دفعه أو انلغى)')
  }
  const now = deps.now()
  const who = { phone: o.phone, deviceId: o.deviceId }
  const ids = new Set([o.id, ...(await findOpenOrdersOf(deps.db, who))])
  for (const id of ids) {
    const r = await findOrderById(deps.db, id)
    if (!r || r.spamAt || !SPAMMABLE.includes(r.status)) continue
    // Through the state machine: pending_payment → expired, payment_submitted → rejected.
    const target = r.status === 'pending_payment' ? 'expired' : r.status === 'payment_submitted' ? 'rejected' : null
    if (target && !canTransition(r.status, target)) continue
    const patch: Partial<NewOrderRow> =
      target === 'expired'
        ? { status: target, expiredAt: now }
        : target === 'rejected'
          ? { status: target, rejectedAt: now, rejectReason: 'طلب وهمي', paymentReviewedBy: staffId }
          : {}
    const updated = await updateOrderIfStatus(deps.db, r.id, [r.status], { ...patch, spamAt: now })
    if (updated) deps.publish((await findOrderById(deps.db, r.id))!, 'updated')
  }
  await blockClient(deps.db, now, who, o.code)
  return toStaffOrder((await findOrderById(deps.db, o.id))!, deps.config, now.getTime())
}

export const staffActions = {
  markSpam,

  confirmPayment: (deps: StaffOrderDeps, code: string, staffId: string) =>
    transition(deps, code, 'confirmed', (now) => ({ confirmedAt: now, paymentReviewedBy: staffId })),

  rejectPayment: (deps: StaffOrderDeps, code: string, staffId: string, reason: string) =>
    transition(deps, code, 'rejected', (now) => ({
      rejectedAt: now,
      rejectReason: reason,
      paymentReviewedBy: staffId,
    })),

  start: (deps: StaffOrderDeps, code: string) =>
    transition(
      deps,
      code,
      'preparing',
      (now) => ({ preparingAt: now }),
      (o) => {
        if (o.type === 'preorder' && !o.arrivedAt) {
          throw new HttpError(409, 'not_arrived', 'الطلب المسبق بيتحضّر لما يوصل الزبون')
        }
      },
    ),

  ready: (deps: StaffOrderDeps, code: string) => transition(deps, code, 'ready', (now) => ({ readyAt: now })),

  /** ready → served (dine-in) or picked_up (pickup / preorder). */
  handover: (deps: StaffOrderDeps, code: string) =>
    transition(
      deps,
      code,
      (o) => (o.type === 'dine_in' ? 'served' : 'picked_up'),
      (now) => ({ completedAt: now }),
    ),

  close: (deps: StaffOrderDeps, code: string) =>
    transition(
      deps,
      code,
      'closed',
      (now) => ({ closedAt: now }),
      (o) => {
        if (owesPayment(o)) throw new HttpError(409, 'not_paid', 'الزبون لسا ما دفع، سجّل الدفع أول')
      },
    ),

  /** Pay-after-eating: the cashier took the money (cash or a transfer they checked). No status change. */
  async recordPayment(deps: StaffOrderDeps, code: string, staffId: string, via: PaidVia): Promise<StaffOrder> {
    const o = await load(deps, code)
    if (!o.payLater) throw new HttpError(409, 'not_pay_later', 'هالطلب مدفوع من الأول')
    if (o.paidAt) return toStaffOrder(o, deps.config, deps.now().getTime())
    if (!PAYABLE.includes(o.status)) throw STATUS_STALE()
    const updated = await updateOrderIfStatus(deps.db, o.id, [o.status], {
      paidAt: deps.now(),
      paidVia: via,
      paymentReviewedBy: staffId,
    })
    if (!updated) throw STATUS_STALE()
    const fresh = (await findOrderById(deps.db, o.id))!
    deps.publish(fresh, 'updated')
    return toStaffOrder(fresh, deps.config, deps.now().getTime())
  },

  /** The preorder customer told the cashier they are here. Not a status change: sets arrived_at. */
  async arrived(deps: StaffOrderDeps, code: string, input: StaffArrivedInput): Promise<StaffOrder> {
    const o = await load(deps, code)
    if (o.type !== 'preorder') throw new HttpError(409, 'not_preorder', '"وصل" للطلب المسبق بس')
    if (o.arrivedAt) return toStaffOrder(o, deps.config, deps.now().getTime())
    if (!ARRIVABLE.includes(o.status)) {
      throw new HttpError(409, 'invalid_status', 'الزبون لازم يبعت الدفع أول', { status: o.status })
    }
    let tableId = o.tableId
    if (input.tableNumber !== undefined) {
      const [t] = await deps.db
        .select()
        .from(tables)
        .where(and(eq(tables.number, input.tableNumber), eq(tables.isActive, true)))
        .limit(1)
      if (!t) throw new HttpError(422, 'invalid_table', 'رقم الطاولة غير موجود')
      tableId = t.id
    }
    const updated = await updateOrderIfStatus(deps.db, o.id, ARRIVABLE, { arrivedAt: deps.now(), tableId })
    if (!updated) throw STATUS_STALE()
    const fresh = (await findOrderById(deps.db, o.id))!
    deps.publish(fresh, 'updated')
    return toStaffOrder(fresh, deps.config, deps.now().getTime())
  },
}
