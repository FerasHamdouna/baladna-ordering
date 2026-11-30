import { randomBytes, timingSafeEqual } from 'node:crypto'
import {
  type ArrivedInput,
  canTransition,
  type CreateOrderParsed,
  type CreateOrderResponse,
  ORDER_STATUS_LABEL_AR,
  OrderPublic,
  type OrderRating,
  type OrderStatus,
  type RatingInput,
  type ReceiptFields,
} from '@baladna/shared'
import { eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { ratings } from '../../db/schema'
import { HttpError } from '../../errors'
import { assertMayOrder, SPAM_ERROR } from './abuse'
import { toIls } from '../../money'
import type { ReceiptStorage } from '../../storage/receipt-storage'
import { businessDate, isWithinHours } from '../../time'
import { getOpeningHours, getPayLaterEnabled, getPaymentTimeoutMinutes } from '../settings/settings.service'
import { detectImage } from './image'
import {
  expireOverdueOrders,
  findActiveTableByToken,
  findItemsForPricing,
  findOrderByCode,
  findOrderById,
  insertOrder,
  type NewOrderItemRow,
  type OrderWithLines,
  updateOrderIfStatus,
} from './orders.repository'

export interface OrderDeps {
  db: Db
  storage: ReceiptStorage
  /**
   * Broadcasts a change (Socket.IO): `order:updated` to the customer room, `order:new` /
   * `order:updated` to the staff rooms. See app.ts.
   */
  publish: (order: OrderWithLines, event: 'new' | 'updated') => void
  now: () => Date
}

/** Pickup may be booked from a few minutes ago (clock skew) up to this far ahead. */
const PICKUP_MAX_AHEAD_MS = 12 * 60 * 60 * 1000
const PICKUP_SKEW_MS = 5 * 60 * 1000
/** States from which a preorder customer may tap "arrived" (payment sent or already confirmed). */
const ARRIVABLE: readonly OrderStatus[] = ['payment_submitted', 'confirmed']

const iso = (d: Date | null) => (d ? d.toISOString() : null)

type StoredAddon = { id: string; name: string; price: number }

export function toOrderPublic(o: OrderWithLines): OrderPublic {
  return OrderPublic.parse({
    code: o.code,
    type: o.type,
    status: o.status,
    statusLabel: ORDER_STATUS_LABEL_AR[o.status],
    items: o.items.map((l) => ({
      itemId: l.itemId,
      variantId: l.variantId,
      nameAr: l.itemNameAr,
      variantLabel: l.variantLabel,
      qty: l.qty,
      unitPrice: toIls(l.unitPrice),
      lineTotal: toIls(l.unitPrice * l.qty),
      addons: (l.addonsJson as StoredAddon[]).map((a) => ({ id: a.id, name: a.name, price: toIls(a.price) })),
      note: l.note,
    })),
    currency: 'ILS',
    total: toIls(o.total),
    note: o.note,
    tableNumber: o.table?.number ?? null,
    pickupTime: iso(o.pickupTime),
    paymentMethod: o.paymentMethod,
    paymentDeadline: o.paymentDeadline.toISOString(),
    rejectReason: o.rejectReason,
    payLater: o.payLater,
    paidVia: o.paidVia,
    timestamps: {
      createdAt: o.createdAt.toISOString(),
      paymentSubmittedAt: iso(o.paymentSubmittedAt),
      rejectedAt: iso(o.rejectedAt),
      expiredAt: iso(o.expiredAt),
      confirmedAt: iso(o.confirmedAt),
      arrivedAt: iso(o.arrivedAt),
      preparingAt: iso(o.preparingAt),
      readyAt: iso(o.readyAt),
      completedAt: iso(o.completedAt),
      closedAt: iso(o.closedAt),
      paidAt: iso(o.paidAt),
    },
  })
}

/** Prices every line from the DB. Client-sent prices are never read (the zod schema strips them). */
async function priceLines(db: Db, input: CreateOrderParsed) {
  const found = await findItemsForPricing(db, [...new Set(input.items.map((l) => l.itemId))])
  const byId = new Map(found.map((i) => [i.id, i]))

  const lines: NewOrderItemRow[] = input.items.map((line, index) => {
    const item = byId.get(line.itemId)
    if (
      !item ||
      !item.isAvailable ||
      item.isHidden ||
      item.archivedAt ||
      !item.category.isActive ||
      item.category.archivedAt
    ) {
      throw new HttpError(422, 'item_unavailable', 'في صنف بالسلة مش متوفر حالياً', { index, itemId: line.itemId })
    }
    const variant = item.variants.find((v) => v.id === line.variantId && !v.archivedAt)
    if (!variant) throw new HttpError(422, 'invalid_variant', 'الحجم المختار غير صحيح', { index })

    const addons = [...new Set(line.addonIds)].map((id) => {
      const a = item.addons.find((x) => x.id === id && x.isAvailable)
      if (!a) throw new HttpError(422, 'invalid_addon', 'في إضافة مش متوفرة', { index, addonId: id })
      return { id: a.id, name: a.name, price: a.price }
    })

    return {
      itemId: item.id,
      variantId: variant.id,
      itemNameAr: item.nameAr,
      variantLabel: variant.label,
      qty: line.qty,
      unitPrice: variant.price + addons.reduce((s, a) => s + a.price, 0),
      addonsJson: addons,
      note: line.note || null,
    }
  })
  const total = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0)
  return { lines, total }
}

async function publishById(deps: OrderDeps, id: string) {
  const o = await findOrderById(deps.db, id)
  if (o) deps.publish(o, 'updated')
}

export async function createOrder(
  deps: OrderDeps,
  input: CreateOrderParsed,
  client: { deviceId?: string | null } = {},
): Promise<CreateOrderResponse> {
  const { db } = deps
  const now = deps.now()

  let tableId: string | null = null
  let customerName: string | null = null
  let phone: string | null = null
  let pickupTime: Date | null = null

  if (input.type === 'dine_in') {
    const table = await findActiveTableByToken(db, input.tableToken)
    if (!table) throw new HttpError(422, 'invalid_table', 'رمز الطاولة غير صالح، امسح QR الطاولة مرة ثانية')
    tableId = table.id
    customerName = input.customerName ?? null
  } else {
    customerName = input.customerName
    phone = input.phone
  }

  if (input.type === 'pickup') {
    pickupTime = new Date(input.pickupTime)
    const delta = pickupTime.getTime() - now.getTime()
    if (delta < -PICKUP_SKEW_MS || delta > PICKUP_MAX_AHEAD_MS) {
      throw new HttpError(422, 'invalid_pickup_time', 'وقت الاستلام لازم يكون خلال الساعات الجاية')
    }
    const hours = await getOpeningHours(db)
    if (hours && !isWithinHours(pickupTime, hours)) {
      throw new HttpError(
        422,
        'outside_opening_hours',
        `وقت الاستلام خارج ساعات الدوام (${hours.open}–${hours.close})`,
        {
          hours,
        },
      )
    }
  }

  const { lines, total } = await priceLines(db, input)
  const timeoutMin = await getPaymentTimeoutMinutes(db)
  const deviceId = client.deviceId ?? null
  await assertMayOrder(db, now, { phone, deviceId })
  const accessToken = randomBytes(24).toString('base64url')

  const row = await insertOrder(
    db,
    {
      type: input.type,
      businessDate: businessDate(now),
      accessToken,
      tableId,
      customerName,
      phone,
      pickupTime,
      status: 'pending_payment',
      total,
      note: input.note || null,
      paymentMethod: input.paymentMethod,
      deviceId,
      createdAt: now,
      paymentDeadline: new Date(now.getTime() + timeoutMin * 60_000),
    },
    lines,
  )
  const full = (await findOrderById(db, row.id))!
  deps.publish(full, 'new')
  return { order: toOrderPublic(full), accessToken }
}

/** pending_payment past its deadline becomes expired the moment anyone looks at it. */
async function expireIfDue(deps: OrderDeps, o: OrderWithLines): Promise<OrderWithLines> {
  const now = deps.now()
  if (o.status !== 'pending_payment' || o.paymentDeadline > now) return o
  const updated = await updateOrderIfStatus(deps.db, o.id, ['pending_payment'], { status: 'expired', expiredAt: now })
  const fresh = (await findOrderById(deps.db, o.id))!
  if (updated) deps.publish(fresh, 'updated')
  return fresh
}

export async function getOrderPublic(deps: OrderDeps, code: string, accessToken?: string): Promise<OrderPublic> {
  const o = await findOrderByCode(deps.db, code, accessToken)
  if (!o) throw new HttpError(404, 'order_not_found', 'ما لقينا هالطلب')
  return toOrderPublic(await expireIfDue(deps, o))
}

/** Loads an order for a customer action; the access token from `POST /orders` must match. */
async function loadForCustomer(deps: OrderDeps, code: string, accessToken: string | undefined) {
  if (!accessToken) throw new HttpError(401, 'token_required', 'افتح الطلب من نفس الجهاز اللي طلبت منه')
  const o = await findOrderByCode(deps.db, code, accessToken)
  // findOrderByCode matched the token in SQL; compare again in constant time for good measure.
  if (!o || !safeEqual(o.accessToken, accessToken)) throw new HttpError(404, 'order_not_found', 'ما لقينا هالطلب')
  return expireIfDue(deps, o)
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/**
 * Customer submits payment proof: an image (jpeg/png/webp, checked by magic bytes) and/or the
 * sender name + transfer reference (the PRD §4 fallback when the upload fails on a weak network).
 * Moves pending_payment | rejected → payment_submitted.
 */
export async function submitReceipt(
  deps: OrderDeps,
  code: string,
  accessToken: string | undefined,
  input: { file?: Buffer; fields: ReceiptFields },
): Promise<OrderPublic> {
  const o = await loadForCustomer(deps, code, accessToken)
  if (o.spamAt) throw SPAM_ERROR()
  if (!canTransition(o.status, 'payment_submitted')) {
    const msg =
      o.status === 'expired' ? 'انتهت مهلة الدفع لهالطلب، اطلب من جديد' : 'الدفع لهالطلب انبعث أو انأكد من قبل'
    throw new HttpError(409, 'invalid_status', msg, { status: o.status })
  }

  const image = input.file ? detectImage(input.file) : null
  if (input.file && !image) {
    throw new HttpError(415, 'unsupported_file', 'لازم تكون صورة (JPG أو PNG أو WEBP)')
  }
  // Without a photo the sender name is enough (the customer may not manage to upload it): the
  // cashier finds the transfer by name and amount. The last digits are optional.
  if (!input.file && !input.fields.paymentSender) {
    throw new HttpError(400, 'receipt_required', 'ارفع صورة الإشعار، أو اكتب اسم المحوِّل')
  }

  const key = input.file && image ? await deps.storage.put({ data: input.file, ...image }) : null
  const now = deps.now()
  const updated = await updateOrderIfStatus(deps.db, o.id, ['pending_payment', 'rejected'], {
    status: 'payment_submitted',
    paymentSubmittedAt: now,
    paymentProofUrl: key ?? o.paymentProofUrl,
    paymentSender: input.fields.paymentSender ?? null,
    paymentRef: input.fields.paymentRef ?? null,
    rejectReason: null,
    payLater: false,
  })
  if (!updated) {
    if (key) await deps.storage.delete(key)
    throw new HttpError(409, 'invalid_status', 'حالة الطلب تغيرت، حدّث الصفحة')
  }
  // TODO: warn the cashier when paymentRef was already used on another order (PRD §4).
  const fresh = (await findOrderById(deps.db, o.id))!
  deps.publish(fresh, 'updated')
  return toOrderPublic(fresh)
}

/**
 * Dine-in "pay after eating": the order goes to the cashier like a payment to check
 * (payment_submitted, pay_later = true); the cashier accepts it and records the payment later.
 * Only for table orders, and only while the restaurant has the option on.
 */
export async function choosePayLater(
  deps: OrderDeps,
  code: string,
  accessToken: string | undefined,
): Promise<OrderPublic> {
  const o = await loadForCustomer(deps, code, accessToken)
  if (o.spamAt) throw SPAM_ERROR()
  if (o.type !== 'dine_in') throw new HttpError(409, 'pay_later_dine_in_only', 'الدفع بعد الأكل للطاولات بس')
  if (!(await getPayLaterEnabled(deps.db))) {
    throw new HttpError(409, 'pay_later_disabled', 'الدفع بعد الأكل مش متاح هلأ، حوّل وارفع الإشعار')
  }
  if (o.status === 'payment_submitted' && o.payLater) return toOrderPublic(o)
  if (!canTransition(o.status, 'payment_submitted')) {
    const msg = o.status === 'expired' ? 'انتهت مهلة الطلب، اطلب من جديد' : 'الطلب انبعث للكاشير أو انأكد من قبل'
    throw new HttpError(409, 'invalid_status', msg, { status: o.status })
  }
  const updated = await updateOrderIfStatus(deps.db, o.id, ['pending_payment', 'rejected'], {
    status: 'payment_submitted',
    paymentSubmittedAt: deps.now(),
    payLater: true,
    rejectReason: null,
  })
  if (!updated) throw new HttpError(409, 'invalid_status', 'حالة الطلب تغيرت، حدّث الصفحة')
  const fresh = (await findOrderById(deps.db, o.id))!
  deps.publish(fresh, 'updated')
  return toOrderPublic(fresh)
}

/** Preorder customer is at the restaurant: sets arrived_at (the kitchen starts after this). */
export async function markArrived(
  deps: OrderDeps,
  code: string,
  accessToken: string | undefined,
  input: ArrivedInput,
): Promise<OrderPublic> {
  const o = await loadForCustomer(deps, code, accessToken)
  if (o.type !== 'preorder') throw new HttpError(409, 'not_preorder', 'زر "وصلت" للطلب المسبق بس')
  if (o.arrivedAt) return toOrderPublic(o)
  if (!ARRIVABLE.includes(o.status)) {
    throw new HttpError(409, 'invalid_status', 'لازم تبعت الدفع قبل ما تضغط "وصلت"', { status: o.status })
  }

  let tableId = o.tableId
  if (input.tableToken) {
    const table = await findActiveTableByToken(deps.db, input.tableToken)
    if (!table) throw new HttpError(422, 'invalid_table', 'رمز الطاولة غير صالح، امسح QR الطاولة مرة ثانية')
    tableId = table.id
  }

  const updated = await updateOrderIfStatus(deps.db, o.id, ARRIVABLE, { arrivedAt: deps.now(), tableId })
  if (!updated) throw new HttpError(409, 'invalid_status', 'حالة الطلب تغيرت، حدّث الصفحة')
  const fresh = (await findOrderById(deps.db, o.id))!
  deps.publish(fresh, 'updated')
  return toOrderPublic(fresh)
}

/** Periodically expires unpaid orders and broadcasts the change. Returns a stop function. */
export function startExpirySweeper(deps: OrderDeps, intervalMs = 60_000, onError?: (e: unknown) => void) {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      for (const id of await expireOverdueOrders(deps.db, deps.now())) await publishById(deps, id)
    } catch (e) {
      onError?.(e)
    } finally {
      running = false
    }
  }, intervalMs)
  timer.unref()
  return () => clearInterval(timer)
}

// ── Ratings ─────────────────────────────────────────────────────────────────

const FINISHED: readonly string[] = ['served', 'picked_up', 'closed']

const toOrderRating = (r: typeof ratings.$inferSelect): OrderRating => ({
  stars: r.stars,
  comment: r.comment,
  createdAt: r.createdAt.toISOString(),
})

/** The customer's own rating of their order, or null. */
export async function getRating(deps: OrderDeps, code: string, accessToken: string | undefined) {
  const o = await loadForCustomer(deps, code, accessToken)
  const [row] = await deps.db.select().from(ratings).where(eq(ratings.orderId, o.id)).limit(1)
  return row ? toOrderRating(row) : null
}

/** Once per order, after it was served / picked up. Goes to the owner only (PRD §6.1). */
export async function rateOrder(deps: OrderDeps, code: string, accessToken: string | undefined, input: RatingInput) {
  const o = await loadForCustomer(deps, code, accessToken)
  if (!FINISHED.includes(o.status)) {
    throw new HttpError(409, 'order_not_finished', 'بتقدر تقيّم بعد ما يوصلك أكلك')
  }
  const [row] = await deps.db
    .insert(ratings)
    .values({ orderId: o.id, stars: input.stars, comment: input.comment || null, createdAt: deps.now() })
    .onConflictDoNothing({ target: ratings.orderId })
    .returning()
  if (!row) throw new HttpError(409, 'already_rated', 'قيّمت هالطلب من قبل، شكراً إلك')
  return toOrderRating(row)
}
