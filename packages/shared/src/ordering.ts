import { z } from 'zod'
import { OrderStatus, OrderType } from './order'

/**
 * Ordering contracts between the web app and the API (PRD §3, §4, §5).
 * Prices are ILS numbers, timestamps are ISO-8601 strings (UTC), as everywhere in this package.
 */

/** Payment wallets (PRD §4): Bank of Palestine app or PalPay. Bank transfer only, verified by hand. */
export const PaymentMethod = z.enum(['bop', 'palpay'])
export type PaymentMethod = z.infer<typeof PaymentMethod>

/** How a pay-after-eating order was finally paid, as the cashier recorded it. */
export const PaidVia = z.enum(['cash', 'bop', 'palpay'])
export type PaidVia = z.infer<typeof PaidVia>
export const PAID_VIA_LABEL_AR: Readonly<Record<PaidVia, string>> = {
  cash: 'كاش',
  bop: 'بنك فلسطين',
  palpay: 'PalPay',
}

/**
 * Palestinian mobile number (Jawwal 059 / Ooredoo 056), with or without +970 / +972 / 00970,
 * spaces or dashes. Normalised to the local form `05XXXXXXXX`.
 */
export const PalestinianMobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-().]/g, '').replace(/^00/, '+'))
  .pipe(z.string().regex(/^(?:\+97[02]|0)?5[69]\d{7}$/, 'رقم جوال غير صحيح (مثال: 0599123456)'))
  .transform((v) => `0${v.slice(-9)}`)
export type PalestinianMobile = z.infer<typeof PalestinianMobile>

const Note = z.string().trim().max(200)
const CustomerName = z.string().trim().min(2).max(60)

/** One cart line. Only ids and quantities: the server looks every price up itself. */
export const CreateOrderItemInput = z.object({
  itemId: z.uuid(),
  variantId: z.uuid(),
  qty: z.number().int().min(1).max(20),
  addonIds: z.array(z.uuid()).max(10).default([]),
  note: Note.optional(),
})
export type CreateOrderItemInput = z.input<typeof CreateOrderItemInput>

const OrderBase = {
  items: z.array(CreateOrderItemInput).min(1).max(30),
  note: Note.optional(),
  paymentMethod: PaymentMethod,
}

/**
 * Body of `POST /orders`. Unknown keys (e.g. a client-side `price` or `total`) are stripped and ignored.
 * - dine_in: `tableToken` from the table's QR code; the name is optional.
 * - pickup: name + phone + `pickupTime` (ISO); must fall within opening hours when they are set.
 * - preorder: name + phone; preparation starts when the customer taps "arrived".
 */
export const CreateOrderInput = z.discriminatedUnion('type', [
  z.object({
    ...OrderBase,
    type: z.literal('dine_in'),
    tableToken: z.string().trim().min(8).max(128),
    customerName: CustomerName.optional(),
  }),
  z.object({
    ...OrderBase,
    type: z.literal('pickup'),
    customerName: CustomerName,
    phone: PalestinianMobile,
    pickupTime: z.iso.datetime({ offset: true }),
  }),
  z.object({
    ...OrderBase,
    type: z.literal('preorder'),
    customerName: CustomerName,
    phone: PalestinianMobile,
  }),
])
/** What the client sends (before defaults/normalisation). */
export type CreateOrderInput = z.input<typeof CreateOrderInput>
/** What the server works with after parsing. */
export type CreateOrderParsed = z.output<typeof CreateOrderInput>

export const OrderLineAddon = z.object({ id: z.string(), name: z.string(), price: z.number().nonnegative() })
export type OrderLineAddon = z.infer<typeof OrderLineAddon>

export const OrderLinePublic = z.object({
  itemId: z.string(),
  variantId: z.string(),
  nameAr: z.string(),
  variantLabel: z.string(),
  qty: z.number().int().positive(),
  /** Variant price + chosen addons, ILS, as charged at order time. */
  unitPrice: z.number().nonnegative(),
  /** unitPrice × qty, ILS. */
  lineTotal: z.number().nonnegative(),
  addons: z.array(OrderLineAddon),
  note: z.string().nullable(),
})
export type OrderLinePublic = z.infer<typeof OrderLinePublic>

const Ts = z.string().nullable()

/** When each step happened (PRD §5). `null` = not reached (yet). */
export const OrderTimestamps = z.object({
  createdAt: z.string(),
  paymentSubmittedAt: Ts,
  rejectedAt: Ts,
  expiredAt: Ts,
  confirmedAt: Ts,
  arrivedAt: Ts,
  preparingAt: Ts,
  readyAt: Ts,
  /** served (dine-in) or picked up. */
  completedAt: Ts,
  closedAt: Ts,
  /** Pay-after-eating order: when the cashier recorded the payment. */
  paidAt: Ts,
})
export type OrderTimestamps = z.infer<typeof OrderTimestamps>

/**
 * Public view of an order: `GET /orders/:code`, the `order:updated` socket event, and the
 * `POST /orders` response. Never contains the phone number, the customer name or the receipt.
 */
export const OrderPublic = z.object({
  code: z.string(),
  type: OrderType,
  status: OrderStatus,
  statusLabel: z.string(),
  items: z.array(OrderLinePublic),
  currency: z.literal('ILS'),
  total: z.number().nonnegative(),
  note: z.string().nullable(),
  tableNumber: z.number().int().nullable(),
  pickupTime: Ts,
  paymentMethod: PaymentMethod,
  /** Pay (and upload the receipt) before this, or the order expires. */
  paymentDeadline: z.string(),
  rejectReason: z.string().nullable(),
  /**
   * Dine-in "pay after eating": the cashier accepts the order without a transfer, the kitchen
   * cooks it, and the cashier records the payment (`paidVia`, `timestamps.paidAt`) at the end.
   */
  payLater: z.boolean(),
  paidVia: PaidVia.nullable(),
  timestamps: OrderTimestamps,
})
export type OrderPublic = z.infer<typeof OrderPublic>

/**
 * Response of `POST /orders`. Keep `accessToken` on the device (localStorage): it is required to
 * upload the receipt and to mark "arrived", so nobody can act on an order just by guessing its code.
 */
export const CreateOrderResponse = z.object({
  order: OrderPublic,
  accessToken: z.string(),
})
export type CreateOrderResponse = z.infer<typeof CreateOrderResponse>

/** Text fields sent with the receipt (multipart) on `POST /orders/:code/receipt`. */
export const ReceiptFields = z.object({
  /** Without a photo the sender name alone is enough: the cashier finds the transfer by name + amount. */
  paymentSender: z.string().trim().min(2).max(60).optional(),
  /** Transfer reference, or at least its last 4 digits (PRD §4). Optional. */
  paymentRef: z.string().trim().min(4).max(40).optional(),
})
export type ReceiptFields = z.infer<typeof ReceiptFields>

/**
 * Body of `POST /orders/:code/arrived` (preorder only). `tableToken` is optional: when the customer
 * scanned a table's QR code on arrival, the order is attached to that table.
 */
export const ArrivedInput = z.object({
  tableToken: z.string().trim().min(8).max(128).optional(),
})
export type ArrivedInput = z.infer<typeof ArrivedInput>

/** One wallet the customer can pay into. */
export const PaymentAccount = z.object({
  method: PaymentMethod,
  label: z.string(),
  /** Account number (bank) or wallet number (PalPay), shown with a copy button. */
  accountNumber: z.string(),
  accountHolder: z.string(),
})
export type PaymentAccount = z.infer<typeof PaymentAccount>

/** Response of `GET /settings/payment`. */
export const PaymentSettings = z.object({
  methods: z.array(PaymentAccount),
  /** Dine-in customers may choose "pay after eating" (the restaurant turns it off when busy). */
  payLaterEnabled: z.boolean(),
  /** Minutes the customer has to pay after placing the order. */
  paymentTimeoutMinutes: z.number().int().positive(),
})
export type PaymentSettings = z.infer<typeof PaymentSettings>

/** Socket.IO contract (same server as the API). */
export const ORDER_ROOM = (code: string) => `order:${code}`
export const SOCKET_EVENTS = {
  /** client → server: `{ code }`, ack `{ ok: true, order } | { ok: false, error }`. */
  orderJoin: 'order:join',
  /** client → server: `{ code }`. */
  orderLeave: 'order:leave',
  /** server → client: `OrderPublic`, on every change. */
  orderUpdated: 'order:updated',
} as const

/** Error body for every 4xx/5xx from the ordering endpoints. `message` is Arabic, for the customer. */
export const ApiError = z.object({
  error: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
})
export type ApiError = z.infer<typeof ApiError>

// ── Ratings (PRD §6.1): private feedback for the owner, never shown publicly ──

/** Body of `POST /orders/:code/rating` (x-order-token required; once per order, after it is served). */
export const RatingInput = z.object({
  stars: z.number().int().min(1, 'اختار عدد النجوم').max(5),
  comment: z.string().trim().max(500).optional(),
})
export type RatingInput = z.infer<typeof RatingInput>

/** The customer's rating of their order (`GET` / `POST /orders/:code/rating`). */
export const OrderRating = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().nullable(),
  createdAt: z.string(),
})
export type OrderRating = z.infer<typeof OrderRating>

/** Response of `GET /orders/:code/rating`: null until the customer rates. */
export const OrderRatingResponse = z.object({ rating: OrderRating.nullable() })
export type OrderRatingResponse = z.infer<typeof OrderRatingResponse>

/**
 * Body of `POST /tables/find`: the customer can't scan the table's QR code, so they type the table
 * number and the short code printed under it. Answers the table's QR token (as if scanned).
 */
export const FindTableInput = z.object({
  number: z.coerce.number().int().min(1, 'اكتب رقم الطاولة').max(999),
  code: z
    .string()
    .trim()
    .min(4, 'الكود 4 أحرف')
    .max(8, 'الكود 4 أحرف'),
})
export type FindTableInput = z.input<typeof FindTableInput>
export const FindTableResponse = z.object({ token: z.string(), number: z.number().int() })
export type FindTableResponse = z.infer<typeof FindTableResponse>
