import type { OrderType, PaymentMethod, StaffOrder } from '@baladna/shared'

/** Board lanes (PRD §6.2) and how API statuses map onto them. */
export type Lane = 'verify' | 'pay' | 'kitchen' | 'ready'

export const LANES: { s: Lane; t: string; sub: string; empty: string }[] = [
  { s: 'verify', t: 'للتأكيد', sub: 'إيصالات بتستنى', empty: 'ما في إيصالات بتستنى' },
  { s: 'pay', t: 'بانتظار الدفع', sub: 'لسا ما رفعوا إيصال', empty: 'ما في طلبات بانتظار دفع' },
  { s: 'kitchen', t: 'بالمطبخ', sub: 'عم بتتحضّر', empty: 'المطبخ فاضي' },
  { s: 'ready', t: 'جاهز', sub: 'سلّم للزبون', empty: 'ما في طلبات جاهزة' },
]

export const PAY_LABEL: Record<PaymentMethod, string> = { bop: 'بنك فلسطين', palpay: 'PalPay' }

export const MIN = 60_000
/** A receipt waiting longer than this is late (PRD §6.2). */
export const SLA_MS = 2 * MIN
export const UNDO_MS = 6_000

/** Pay-after-eating order the cashier still has to take the money for. */
export const owesPayment = (o: StaffOrder) => o.payLater && !o.timestamps.paidAt

export function laneOf(o: StaffOrder): Lane | null {
  // Served at the table but not paid yet: stays under جاهز with a "تم الدفع" button.
  if (o.status === 'served' && owesPayment(o)) return 'ready'
  switch (o.status) {
    case 'payment_submitted':
      return 'verify'
    case 'pending_payment':
    case 'rejected':
      return 'pay'
    case 'confirmed':
    case 'preparing':
      return 'kitchen'
    case 'ready':
      return 'ready'
    default:
      return null
  }
}

const ms = (s: string | null | undefined) => (s ? Date.parse(s) : NaN)

/** Paid pre-order whose customer has not arrived yet: the kitchen does not start it. */
export const isWaiting = (o: StaffOrder) =>
  o.type === 'preorder' && !o.timestamps.arrivedAt && (o.status === 'confirmed' || o.status === 'preparing')

export const uploadedAt = (o: StaffOrder) => ms(o.timestamps.paymentSubmittedAt ?? o.timestamps.createdAt)
export const kitchenSince = (o: StaffOrder) =>
  ms(o.timestamps.preparingAt ?? o.timestamps.arrivedAt ?? o.timestamps.confirmedAt ?? o.timestamps.createdAt)
export const readySince = (o: StaffOrder) => ms(o.timestamps.readyAt ?? o.timestamps.createdAt)

/** Re-upload after an earlier rejection. */
export const isResubmit = (o: StaffOrder) => o.status === 'payment_submitted' && !!o.timestamps.rejectedAt
/** The customer pressed "دفعت" and typed sender + last 4 instead of uploading a photo. */
export const isManual = (o: StaffOrder) => !o.receiptUrl && !o.payLater

export const isLate = (o: StaffOrder, now: number) => o.status === 'payment_submitted' && now - uploadedAt(o) > SLA_MS

/** Unseen key: a new upload of the same order is new again. */
export const seenKey = (o: StaffOrder) => `${o.code}@${o.timestamps.paymentSubmittedAt ?? ''}`

export function laneSort(s: Lane) {
  return (a: StaffOrder, b: StaffOrder) => {
    if (s === 'verify') return uploadedAt(a) - uploadedAt(b)
    if (s === 'pay') return ms(a.timestamps.createdAt) - ms(b.timestamps.createdAt)
    if (s === 'kitchen') return Number(isWaiting(a)) - Number(isWaiting(b)) || kitchenSince(a) - kitchenSince(b)
    return readySince(a) - readySince(b)
  }
}

export const TYPE_ICON: Record<OrderType, 'dine' | 'bag' | 'pin'> = { dine_in: 'dine', pickup: 'bag', preorder: 'pin' }

export function clockOf(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('ar-PS-u-nu-latn', { hour: 'numeric', minute: '2-digit' })
}

/** Who the order is for, in one short phrase. */
export const who = (o: StaffOrder) =>
  o.type === 'dine_in' && o.tableNumber != null ? `طاولة ${o.tableNumber}` : (o.customerName ?? 'زبون')

export const typeText = (o: StaffOrder) =>
  o.type === 'dine_in'
    ? 'طاولة'
    : o.type === 'pickup'
      ? `استلام${o.pickupTime ? ` ${clockOf(o.pickupTime)}` : ''}`
      : 'قبل ما يوصل'

export const itemsText = (o: StaffOrder) => o.items.map((i) => `${i.qty}× ${i.nameAr}`).join('، ')

export const money = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

export function fmtAgo(d: number) {
  const s = Math.max(0, Math.floor(d / 1000))
  const m = Math.floor(s / 60)
  return m < 1 ? `${s} ث` : `${m}:${String(s % 60).padStart(2, '0')} د`
}
export const fmtMin = (d: number) => `${Math.max(0, Math.round(d / MIN))} د`

/** Last 4 digits of a transfer reference, or null. */
export function last4(ref: string | null | undefined) {
  const d = (ref ?? '').replace(/\D/g, '')
  return d.length >= 4 ? d.slice(-4) : null
}

const PAID: StaffOrder['status'][] = ['confirmed', 'preparing', 'ready', 'served', 'picked_up', 'closed']

/**
 * Another order whose (confirmed) payment used the same last 4 digits: a possibly reused receipt.
 * `typed` is what the cashier typed from the receipt photo, when the customer gave no reference.
 */
export function duplicateOf(o: StaffOrder, typed: string | undefined, all: Iterable<StaffOrder>): string | null {
  const r = last4(o.paymentRef) ?? (typed && typed.length === 4 ? typed : null)
  if (!r) return null
  for (const x of all) if (x.code !== o.code && PAID.includes(x.status) && last4(x.paymentRef) === r) return x.code
  return null
}

export function matches(o: StaffOrder, f: { pay: string; type: string; q: string }) {
  if (f.pay !== 'all' && o.paymentMethod !== f.pay) return false
  if (f.type !== 'all' && o.type !== f.type) return false
  if (f.q) {
    const q = f.q.replace(/\s+/g, '').toLowerCase()
    const hay = [
      o.code,
      o.code.slice(2),
      o.customerName ?? '',
      (o.phone ?? '').replace(/\s/g, ''),
      o.tableNumber != null ? `طاولة${o.tableNumber}|${o.tableNumber}` : '',
    ]
      .join('|')
      .replace(/\s+/g, '')
      .toLowerCase()
    if (!hay.includes(q)) return false
  }
  return true
}

/** Reject reasons from the approved prototype, each with the message the customer receives. */
export const REASONS: { id: string; t: string; m: (o: StaffOrder) => string }[] = [
  {
    id: 'short',
    t: 'المبلغ ناقص',
    m: (o) => `المبلغ اللي وصلنا أقل من المطلوب (${money(o.total)}₪). حوّل الفرق وارفع الإيصال الجديد.`,
  },
  {
    id: 'blur',
    t: 'الصورة مش واضحة',
    m: () => 'صورة الإيصال مش واضحة. صوّرها مرة تانية وتأكد إنه المبلغ ورقم العملية باينين.',
  },
  {
    id: 'none',
    t: 'التحويل ما وصل',
    m: (o) => `ما وصلنا التحويل لهلأ. تأكد إنك حوّلت على حساب ${PAY_LABEL[o.paymentMethod]} الصحيح لمطعم بلدنا.`,
  },
  { id: 'dup', t: 'إيصال مستخدم قبل', m: () => 'هاد الإيصال مستخدم بطلب تاني. ارفع إيصال التحويل الخاص بهاد الطلب.' },
  { id: 'other', t: 'سبب تاني', m: () => '' },
]
