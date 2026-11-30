import { z } from 'zod'
import { OrderStatus, OrderType } from './order'
import { OrderPublic, PaidVia } from './ordering'

/**
 * Staff contracts (PRD §2, §5, §7): PIN login, the cashier board, the kitchen screen and table calls.
 * Timestamps are ISO-8601 strings (UTC), prices ILS numbers, as everywhere in this package.
 */

/** Staff roles. `admin` may do everything the others can. */
export const StaffRole = z.enum(['cashier', 'kitchen', 'admin'])
export type StaffRole = z.infer<typeof StaffRole>

export const STAFF_ROLE_LABEL_AR: Readonly<Record<StaffRole, string>> = {
  cashier: 'كاشير',
  kitchen: 'مطبخ',
  admin: 'مدير',
}

/** Body of `POST /staff/login`. */
export const StaffLoginInput = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'الرمز لازم يكون من 4 إلى 6 أرقام'),
})
export type StaffLoginInput = z.infer<typeof StaffLoginInput>

/** The signed-in staff member (`GET /staff/me`). */
export const StaffMe = z.object({
  id: z.string(),
  name: z.string(),
  role: StaffRole,
})
export type StaffMe = z.infer<typeof StaffMe>

/**
 * Response of `POST /staff/login`. The session is also set as an httpOnly cookie; `token` is the
 * same session for places that cannot send the cookie (the Socket.IO handshake `auth.token`, or an
 * `Authorization: Bearer` header).
 */
export const StaffLoginResponse = z.object({
  staff: StaffMe,
  token: z.string(),
  expiresAt: z.string(),
})
export type StaffLoginResponse = z.infer<typeof StaffLoginResponse>

// ── Orders, as staff see them ───────────────────────────────────────────────

/** What staff can do to an order. Each maps to `POST /staff/orders/:code/<path>`. */
export const StaffOrderAction = z.enum([
  'confirm_payment',
  'reject_payment',
  'arrived',
  'start',
  'ready',
  'handover',
  'record_payment',
  'close',
  'mark_spam',
])
export type StaffOrderAction = z.infer<typeof StaffOrderAction>

/** URL path segment of each action: `POST /staff/orders/:code/<segment>`. */
export const STAFF_ACTION_PATH: Readonly<Record<StaffOrderAction, string>> = {
  confirm_payment: 'confirm-payment',
  reject_payment: 'reject-payment',
  arrived: 'arrived',
  start: 'start',
  ready: 'ready',
  handover: 'handover',
  record_payment: 'record-payment',
  close: 'close',
  mark_spam: 'spam',
}

/** Roles allowed to perform each action (admin is always allowed as well). */
export const STAFF_ACTION_ROLES: Readonly<Record<StaffOrderAction, readonly StaffRole[]>> = {
  confirm_payment: ['cashier', 'admin'],
  reject_payment: ['cashier', 'admin'],
  arrived: ['cashier', 'admin'],
  start: ['kitchen', 'admin'],
  ready: ['kitchen', 'admin'],
  handover: ['cashier', 'admin'],
  record_payment: ['cashier', 'admin'],
  close: ['cashier', 'admin'],
  mark_spam: ['cashier', 'admin'],
}

export const STAFF_ACTION_LABEL_AR: Readonly<Record<StaffOrderAction, string>> = {
  confirm_payment: 'تأكيد الدفع',
  reject_payment: 'رفض الدفع',
  arrived: 'الزبون وصل',
  start: 'بدء التحضير',
  ready: 'جاهز',
  handover: 'تم التسليم',
  record_payment: 'تسجيل الدفع',
  close: 'إغلاق الطلب',
  mark_spam: 'طلب وهمي',
}

/** Common reasons for rejecting a payment, offered as one-tap chips; free text is allowed too. */
export const REJECT_REASONS_AR = [
  'المبلغ ناقص',
  'ما وصلنا التحويل',
  'الإشعار مش واضح',
  'الإشعار قديم أو مستخدم من قبل',
  'التحويل لحساب غلط',
] as const

/** Body of `POST /staff/orders/:code/reject-payment`. The reason is shown to the customer. */
export const RejectPaymentInput = z.object({
  reason: z.string().trim().min(2, 'اكتب سبب الرفض').max(200),
})
export type RejectPaymentInput = z.infer<typeof RejectPaymentInput>

/** Body of `POST /staff/orders/:code/record-payment` (pay-after-eating orders). */
export const RecordPaymentInput = z.object({ via: PaidVia })
export type RecordPaymentInput = z.infer<typeof RecordPaymentInput>

/** Body of `POST /staff/settings/pay-later`; the response is the same shape. */
export const PayLaterSetting = z.object({ enabled: z.boolean() })
export type PayLaterSetting = z.infer<typeof PayLaterSetting>

/** Body of `POST /staff/orders/:code/arrived` (preorder; the customer told the cashier). */
export const StaffArrivedInput = z.object({
  tableNumber: z.number().int().positive().optional(),
})
export type StaffArrivedInput = z.infer<typeof StaffArrivedInput>

/**
 * An order as the cashier sees it: the public order plus the customer's contact details, the
 * payment proof and what can be done next. `receiptUrl` is a signed, expiring path on the API origin
 * (`/receipts/...?exp=&sig=`); re-fetch the board for a fresh one when it expires.
 */
export const StaffOrder = OrderPublic.extend({
  id: z.string(),
  customerName: z.string().nullable(),
  phone: z.string().nullable(),
  paymentSender: z.string().nullable(),
  paymentRef: z.string().nullable(),
  receiptUrl: z.string().nullable(),
  receiptUrlExpiresAt: z.string().nullable(),
  isDemo: z.boolean(),
  /** Shown on the kitchen screen right now (confirmed/preparing/ready, and a preorder has arrived). */
  inKitchen: z.boolean(),
  /** Actions valid in the current state (not filtered by the viewer's role; see STAFF_ACTION_ROLES). */
  actions: z.array(StaffOrderAction),
})
export type StaffOrder = z.infer<typeof StaffOrder>

/** Columns of the cashier board. `handed_over` = served / picked up, waiting to be closed. */
export const CashierColumn = z.enum([
  'pending_payment',
  'payment_submitted',
  'rejected',
  'confirmed',
  'preparing',
  'ready',
  'handed_over',
  'recent',
])
export type CashierColumn = z.infer<typeof CashierColumn>

export const CASHIER_COLUMN_LABEL_AR: Readonly<Record<CashierColumn, string>> = {
  pending_payment: 'بانتظار الدفع',
  payment_submitted: 'دفع بحاجة تأكيد',
  rejected: 'دفع مرفوض',
  confirmed: 'مؤكد',
  preparing: 'بالمطبخ',
  ready: 'جاهز',
  handed_over: 'تم التسليم',
  recent: 'مغلق / منتهي مؤخراً',
}

/** Response of `GET /staff/orders/board`. Newest first, except `payment_submitted` (oldest first). */
export const CashierBoard = z.object({
  serverTime: z.string(),
  columns: z.record(CashierColumn, z.array(StaffOrder)),
})
export type CashierBoard = z.infer<typeof CashierBoard>

export const KitchenOrderLine = z.object({
  nameAr: z.string(),
  variantLabel: z.string(),
  qty: z.number().int().positive(),
  addons: z.array(z.string()),
  note: z.string().nullable(),
})
export type KitchenOrderLine = z.infer<typeof KitchenOrderLine>

/** An order on the kitchen screen: what to cook, no prices, no payment details. */
export const KitchenOrder = z.object({
  code: z.string(),
  type: OrderType,
  status: OrderStatus,
  statusLabel: z.string(),
  tableNumber: z.number().int().nullable(),
  customerName: z.string().nullable(),
  pickupTime: z.string().nullable(),
  note: z.string().nullable(),
  items: z.array(KitchenOrderLine),
  /** false once the order leaves the kitchen (handed over, closed...): drop it from the screen. */
  inKitchen: z.boolean(),
  confirmedAt: z.string().nullable(),
  arrivedAt: z.string().nullable(),
  preparingAt: z.string().nullable(),
  readyAt: z.string().nullable(),
  /** Whole minutes since payment was confirmed (at `serverTime` / when the event was sent). */
  minutesSinceConfirmed: z.number().int().nullable(),
})
export type KitchenOrder = z.infer<typeof KitchenOrder>

/** Response of `GET /staff/kitchen`. Oldest first in every column. */
export const KitchenBoard = z.object({
  serverTime: z.string(),
  confirmed: z.array(KitchenOrder),
  preparing: z.array(KitchenOrder),
  ready: z.array(KitchenOrder),
})
export type KitchenBoard = z.infer<typeof KitchenBoard>

// ── Table calls ─────────────────────────────────────────────────────────────

export const TableCallType = z.enum(['waiter', 'bill'])
export type TableCallType = z.infer<typeof TableCallType>

export const TABLE_CALL_LABEL_AR: Readonly<Record<TableCallType, string>> = {
  waiter: 'طلب نادل',
  bill: 'طلب الحساب',
}

/** Body of `POST /tables/:token/call`. */
export const TableCallInput = z.object({ type: TableCallType })
export type TableCallInput = z.infer<typeof TableCallInput>

export const TableCall = z.object({
  id: z.string(),
  tableNumber: z.number().int(),
  type: TableCallType,
  typeLabel: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
})
export type TableCall = z.infer<typeof TableCall>

/** Response of `POST /tables/:token/call`. `alreadyOpen`: the same call was already waiting. */
export const TableCallResponse = z.object({ call: TableCall, alreadyOpen: z.boolean() })
export type TableCallResponse = z.infer<typeof TableCallResponse>

// ── Realtime ────────────────────────────────────────────────────────────────

/**
 * Staff sockets authenticate in the handshake: `io(API, { auth: { token }, withCredentials: true })`
 * (the session cookie works too). Cashiers join `staff:cashier`, kitchen staff `staff:kitchen`;
 * an admin picks one with `auth.board` (default cashier).
 */
export const StaffSocketAuth = z.object({
  token: z.string().optional(),
  board: z.enum(['cashier', 'kitchen']).optional(),
})
export type StaffSocketAuth = z.infer<typeof StaffSocketAuth>

export const STAFF_ROOMS = { cashier: 'staff:cashier', kitchen: 'staff:kitchen' } as const

export const STAFF_SOCKET_EVENTS = {
  /** server → staff:cashier: `StaffOrder`, when a customer places an order. */
  orderNew: 'order:new',
  /** server → staff:cashier: `StaffOrder`; → staff:kitchen: `KitchenOrder`. On every change. */
  orderUpdated: 'order:updated',
  /** server → staff:cashier: `TableCall`. */
  tableCallNew: 'table-call:new',
  /** server → staff:cashier: `TableCall` (with `resolvedAt`). */
  tableCallResolved: 'table-call:resolved',
} as const
