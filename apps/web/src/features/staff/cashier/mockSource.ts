import {
  ORDER_STATUS_LABEL_AR,
  TABLE_CALL_LABEL_AR,
  type CashierBoard,
  type CashierColumn,
  type OrderStatus,
  type OrderType,
  type PaymentMethod,
  type StaffOrder,
  type StaffOrderAction,
  type TableCall,
} from '@baladna/shared'
import type { CashierEvents, CashierSource } from './source'

/**
 * In-memory restaurant for trying the cashier screen before the API has a database: the same
 * orders as the approved prototype, new customers every ~45 s, the kitchen finishing orders after
 * a few minutes, and a rejected customer re-uploading. Shapes are exactly the API's (`StaffOrder`).
 */

const MIN = 60_000
const MENU: [name: string, price: number, variant?: string][] = [
  ['شاورما عربي', 14, 'وسط'],
  ['شاورما عربي دبل', 22],
  ['بيتا شاورما', 14, '+ ثومية زيادة'],
  ['صحن شاورما', 28],
  ['وجبة كرسبي', 25, '4 قطع'],
  ['ساندويش كرسبي', 16],
  ['بطاطا', 8, 'كبير'],
  ['أرز مع دجاج', 25, 'ربع'],
  ['ليمون بالنعنع', 15],
  ['بيبسي', 4],
  ['ماء', 2],
]
const NAMES = ['محمد', 'سارة', 'أبو أحمد', 'ليان', 'خالد', 'عمر', 'ريم', 'يوسف', 'هبة', 'نور', 'إياد']
const SURN = ['الشوا', 'أبو شعبان', 'حلس', 'الريس', 'الخضري', 'سكيك', 'عاشور', 'الطويل']
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!
const iso = (t: number) => new Date(t).toISOString()
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Line = StaffOrder['items'][number]
const L = (name: string, qty = 1): Line => {
  const m = MENU.find((x) => x[0] === name)!
  return {
    itemId: `item-${name}`,
    variantId: `var-${name}`,
    nameAr: name,
    variantLabel: m[2] ?? '',
    qty,
    unitPrice: m[1],
    lineTotal: m[1] * qty,
    addons: [],
    note: null,
  }
}

type Seed = {
  code: string
  type: OrderType
  status: OrderStatus
  pay: PaymentMethod
  items: Line[]
  table?: number
  name?: string
  phone?: string
  pickupAt?: number
  note?: string
  created: number
  submitted?: number
  rejected?: number
  rejectReason?: string
  confirmed?: number
  arrived?: number
  preparing?: number
  ready?: number
  completed?: number
  closed?: number
  /** Dine-in "pay after eating". */
  payLater?: boolean
  paid?: number
  /** Image receipt (sender shown on it) or manual "دفعت" (sender + last 4). */
  proof?: { kind: 'img'; sender: string; ref: string } | { kind: 'manual'; sender: string; last4: string }
}

function receiptSvg(o: { pay: PaymentMethod; total: number; sender: string; ref: string; at: number }) {
  const c = o.pay === 'bop' ? '#3F7A59' : '#6A57A8'
  const bank = o.pay === 'bop' ? 'بنك فلسطين' : 'PalPay'
  const time = new Date(o.at).toLocaleTimeString('ar-PS-u-nu-latn', { hour: 'numeric', minute: '2-digit' })
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="420" viewBox="0 0 340 420" font-family="Segoe UI, Tahoma, Arial, sans-serif">
<rect width="340" height="420" rx="16" fill="#fff"/>
<path d="M0 16a16 16 0 0 1 16-16h308a16 16 0 0 1 16 16v30H0z" fill="${c}"/>
<text x="320" y="29" fill="#fff" font-size="15" font-weight="700" text-anchor="end">${bank}</text>
<text x="20" y="29" fill="#fff" font-size="14" font-weight="700">${esc(time)}</text>
<circle cx="170" cy="94" r="24" fill="#E8F2EB"/><path d="M159 94l8 8 14-15" stroke="#2F6B47" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<text x="170" y="150" font-size="16" font-weight="700" text-anchor="middle" fill="#2E2A27">تمت عملية التحويل بنجاح</text>
<text x="170" y="196" font-size="32" font-weight="800" text-anchor="middle" fill="#2E2A27">${o.total.toFixed(2)} ILS</text>
<line x1="20" y1="226" x2="320" y2="226" stroke="#DDD" stroke-dasharray="4 4"/>
<g font-size="15"><text x="320" y="262" fill="#7A716B" font-weight="700" text-anchor="end">من</text><text x="20" y="262" fill="#2E2A27" font-weight="800" text-anchor="start">${esc(o.sender)}</text>
<text x="320" y="298" fill="#7A716B" font-weight="700" text-anchor="end">إلى</text><text x="20" y="298" fill="#2E2A27" font-weight="800" text-anchor="start">مطعم ومطبخ بلدنا</text>
<text x="320" y="334" fill="#7A716B" font-weight="700" text-anchor="end">رقم العملية</text></g><text x="20" y="334" fill="#2E2A27" font-size="15" font-weight="800" direction="ltr">${esc(o.ref)}</text>
<text x="170" y="392" font-size="12" text-anchor="middle" fill="#9A918B">صورة تجريبية بدل إيصال الزبون</text>
</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function actionsOf(
  o: Pick<StaffOrder, 'status' | 'type' | 'payLater'> & { arrivedAt: string | null; paidAt: string | null },
): StaffOrderAction[] {
  const a: StaffOrderAction[] = []
  if (o.status === 'payment_submitted') a.push('confirm_payment', 'reject_payment')
  if (o.type === 'preorder' && !o.arrivedAt && ['pending_payment', 'payment_submitted', 'rejected', 'confirmed'].includes(o.status))
    a.push('arrived')
  if (o.status === 'confirmed' && (o.type !== 'preorder' || o.arrivedAt)) a.push('start')
  if (o.status === 'confirmed' || o.status === 'preparing') a.push('ready')
  if (o.status === 'ready') a.push('handover')
  const owes = o.payLater && !o.paidAt
  if (owes && ['confirmed', 'preparing', 'ready', 'served'].includes(o.status)) a.push('record_payment')
  if ((o.status === 'served' || o.status === 'picked_up') && !owes) a.push('close')
  return a
}

/** Recompute the derived fields after any change. */
function finish(o: StaffOrder): StaffOrder {
  const arrivedAt = o.timestamps.arrivedAt
  return {
    ...o,
    statusLabel: ORDER_STATUS_LABEL_AR[o.status],
    inKitchen: ['confirmed', 'preparing', 'ready'].includes(o.status) && (o.type !== 'preorder' || !!arrivedAt),
    actions: actionsOf({ status: o.status, type: o.type, payLater: o.payLater, arrivedAt, paidAt: o.timestamps.paidAt }),
  }
}

function build(s: Seed): StaffOrder {
  const total = s.items.reduce((a, l) => a + l.lineTotal, 0)
  return finish({
    code: s.code,
    type: s.type,
    status: s.status,
    statusLabel: '',
    items: s.items,
    currency: 'ILS',
    total,
    note: s.note ?? null,
    tableNumber: s.table ?? null,
    pickupTime: s.pickupAt ? iso(s.pickupAt) : null,
    paymentMethod: s.pay,
    paymentDeadline: iso(s.created + 20 * MIN),
    rejectReason: s.rejectReason ?? null,
    payLater: !!s.payLater,
    paidVia: null,
    timestamps: {
      createdAt: iso(s.created),
      paymentSubmittedAt: s.submitted ? iso(s.submitted) : null,
      rejectedAt: s.rejected ? iso(s.rejected) : null,
      expiredAt: null,
      confirmedAt: s.confirmed ? iso(s.confirmed) : null,
      arrivedAt: s.arrived ? iso(s.arrived) : null,
      preparingAt: s.preparing ? iso(s.preparing) : null,
      readyAt: s.ready ? iso(s.ready) : null,
      completedAt: s.completed ? iso(s.completed) : null,
      closedAt: s.closed ? iso(s.closed) : null,
      paidAt: s.paid ? iso(s.paid) : null,
    },
    id: `mock-${s.code}`,
    customerName: s.name ?? null,
    phone: s.phone ?? null,
    paymentSender: s.proof?.sender ?? null,
    paymentRef: s.proof?.kind === 'manual' ? s.proof.last4 : null,
    receiptUrl:
      s.proof?.kind === 'img'
        ? receiptSvg({ pay: s.pay, total, sender: s.proof.sender, ref: s.proof.ref, at: s.submitted ?? s.created })
        : null,
    receiptUrlExpiresAt: null,
    isDemo: true,
    inKitchen: false,
    actions: [],
  })
}

const randRef = () => String(10_000_000 + Math.floor(Math.random() * 89_999_999))
const randPhone = () =>
  `059${Math.floor(Math.random() * 10)} ${100 + Math.floor(Math.random() * 899)} ${100 + Math.floor(Math.random() * 899)}`

function seedOrders(t0: number): StaffOrder[] {
  return [
    { code: 'B-247', type: 'dine_in', table: 5, pay: 'bop', status: 'payment_submitted', created: t0 - 4.2 * MIN, submitted: t0 - 70e3, proof: { kind: 'img', sender: 'محمد الشوا', ref: '88213907' }, items: [L('شاورما عربي دبل', 2), L('بطاطا'), L('بيبسي', 2)] },
    { code: 'B-248', type: 'pickup', name: 'سارة خالد', phone: '0599 412 330', pickupAt: t0 + 25 * MIN, pay: 'palpay', status: 'payment_submitted', created: t0 - 6 * MIN, submitted: t0 - 160e3, proof: { kind: 'manual', sender: 'سارة خالد', last4: '4471' }, items: [L('وجبة كرسبي'), L('ليمون بالنعنع')], note: 'بدون مخلل' },
    { code: 'B-249', type: 'preorder', name: 'أبو أحمد حلس', phone: '0592 118 054', pay: 'palpay', status: 'payment_submitted', created: t0 - 3 * MIN, rejected: t0 - 2 * MIN, submitted: t0 - 35e3, proof: { kind: 'img', sender: 'أحمد حلس', ref: '50017722' }, items: [L('صحن شاورما'), L('أرز مع دجاج'), L('بيبسي', 2)] },
    { code: 'B-250', type: 'dine_in', table: 2, pay: 'bop', status: 'pending_payment', created: t0 - 3.5 * MIN, items: [L('بيتا شاورما', 2), L('ماء', 2)] },
    { code: 'B-244', type: 'pickup', name: 'ليان عاشور', phone: '0567 300 921', pickupAt: t0 + 40 * MIN, pay: 'bop', status: 'rejected', rejectReason: 'صورة الإيصال مش واضحة. صوّرها مرة تانية وتأكد إنه المبلغ ورقم العملية باينين.', created: t0 - 11 * MIN, submitted: t0 - 9 * MIN, rejected: t0 - 8 * MIN, items: [L('ساندويش كرسبي', 2), L('بطاطا')] },
    { code: 'B-241', type: 'dine_in', table: 7, pay: 'palpay', status: 'preparing', created: t0 - 12 * MIN, submitted: t0 - 9 * MIN, confirmed: t0 - 6 * MIN, preparing: t0 - 6 * MIN, items: [L('شاورما عربي', 3), L('بطاطا', 2), L('بيبسي', 3)] },
    { code: 'B-242', type: 'preorder', name: 'خالد الريس', phone: '0598 776 120', pay: 'bop', status: 'confirmed', created: t0 - 15 * MIN, submitted: t0 - 11 * MIN, confirmed: t0 - 9 * MIN, items: [L('وجبة كرسبي', 2), L('ليمون بالنعنع', 2)] },
    { code: 'B-239', type: 'pickup', name: 'عمر سكيك', phone: '0595 003 778', pickupAt: t0, pay: 'bop', status: 'ready', created: t0 - 22 * MIN, submitted: t0 - 20 * MIN, confirmed: t0 - 19 * MIN, preparing: t0 - 18 * MIN, ready: t0 - 2 * MIN, items: [L('صحن شاورما', 2)] },
    { code: 'B-238', type: 'dine_in', table: 3, pay: 'palpay', status: 'ready', created: t0 - 25 * MIN, submitted: t0 - 23 * MIN, confirmed: t0 - 22 * MIN, preparing: t0 - 21 * MIN, ready: t0 - 4 * MIN, items: [L('شاورما عربي دبل'), L('ليمون بالنعنع')] },
    // Dine-in "pay after eating": one waiting for the cashier, one eaten and not paid yet.
    { code: 'B-251', type: 'dine_in', table: 8, pay: 'bop', status: 'payment_submitted', payLater: true, created: t0 - 2 * MIN, submitted: t0 - 50e3, items: [L('صحن شاورما'), L('بطاطا'), L('ليمون بالنعنع', 2)] },
    { code: 'B-236', type: 'dine_in', table: 6, pay: 'bop', status: 'served', payLater: true, created: t0 - 40 * MIN, submitted: t0 - 39 * MIN, confirmed: t0 - 38 * MIN, preparing: t0 - 37 * MIN, ready: t0 - 25 * MIN, completed: t0 - 24 * MIN, items: [L('شاورما عربي دبل', 2), L('بيبسي', 2)] },
    // Already handed over / closed today: their transfer refs make B-248 a duplicate.
    { code: 'B-231', type: 'pickup', name: 'هبة الخضري', phone: '0597 220 114', pay: 'palpay', status: 'picked_up', created: t0 - 70 * MIN, submitted: t0 - 68 * MIN, confirmed: t0 - 66 * MIN, ready: t0 - 55 * MIN, completed: t0 - 50 * MIN, proof: { kind: 'manual', sender: 'هبة الخضري', last4: '4471' }, items: [L('وجبة كرسبي')] },
    { code: 'B-226', type: 'dine_in', table: 1, pay: 'bop', status: 'closed', created: t0 - 120 * MIN, submitted: t0 - 118 * MIN, confirmed: t0 - 117 * MIN, ready: t0 - 105 * MIN, completed: t0 - 95 * MIN, closed: t0 - 80 * MIN, proof: { kind: 'manual', sender: 'إياد سكيك', last4: '1180' }, items: [L('صحن شاورما')] },
  ].map((s) => build(s as Seed))
}

function columnOf(o: StaffOrder): CashierColumn {
  switch (o.status) {
    case 'served':
    case 'picked_up':
      return 'handed_over'
    case 'closed':
    case 'expired':
      return 'recent'
    default:
      return o.status
  }
}

export function createMockSource(): CashierSource {
  const t0 = Date.now()
  const orders = new Map<string, StaffOrder>(seedOrders(t0).map((o) => [o.code, o]))
  let calls: TableCall[] = [
    { id: 'call-1', tableNumber: 4, type: 'waiter', typeLabel: TABLE_CALL_LABEL_AR.waiter, createdAt: iso(t0 - 50e3), resolvedAt: null },
    { id: 'call-2', tableNumber: 9, type: 'bill', typeLabel: TABLE_CALL_LABEL_AR.bill, createdAt: iso(t0 - 2.5 * MIN), resolvedAt: null },
  ]
  let nextNo = 253
  let payLaterOn = true
  const listeners = new Set<CashierEvents>()
  const emit = (o: StaffOrder) => listeners.forEach((l) => l.order(o))

  const update = (code: string, f: (o: StaffOrder) => StaffOrder) => {
    const o = orders.get(code)
    if (!o) return null
    const next = finish(f(o))
    orders.set(code, next)
    emit(next)
    return next
  }
  const stamp = (o: StaffOrder, patch: Partial<StaffOrder['timestamps']>) => ({ ...o.timestamps, ...patch })

  function newOrder(withReceipt: boolean) {
    const type = pick<OrderType>(['dine_in', 'dine_in', 'pickup', 'preorder'])
    const nm = `${pick(NAMES)} ${pick(SURN)}`
    const items: Line[] = []
    for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) {
      const m = pick(MENU)
      if (!items.some((x) => x.nameAr === m[0])) items.push(L(m[0], 1 + Math.floor(Math.random() * 2)))
    }
    const now = Date.now()
    const ref = randRef()
    const o = build({
      code: `B-${nextNo++}`,
      type,
      table: type === 'dine_in' ? 1 + Math.floor(Math.random() * 12) : undefined,
      name: type === 'dine_in' ? undefined : nm,
      phone: type === 'dine_in' ? undefined : randPhone(),
      pickupAt: type === 'pickup' ? now + 30 * MIN : undefined,
      pay: Math.random() < 0.55 ? 'bop' : 'palpay',
      status: withReceipt ? 'payment_submitted' : 'pending_payment',
      created: now - 60e3,
      submitted: withReceipt ? now : undefined,
      items,
      proof: withReceipt
        ? Math.random() < 0.25
          ? { kind: 'manual', sender: nm, last4: ref.slice(-4) }
          : { kind: 'img', sender: nm, ref }
        : undefined,
    })
    orders.set(o.code, o)
    emit(o)
  }

  function upload(code: string) {
    const o = orders.get(code)
    if (!o || (o.status !== 'pending_payment' && o.status !== 'rejected')) return
    const now = Date.now()
    const sender = o.customerName ?? `${pick(NAMES)} ${pick(SURN)}`
    update(code, (x) => ({
      ...x,
      status: 'payment_submitted',
      rejectReason: null,
      payLater: false,
      paymentSender: sender,
      paymentRef: null,
      receiptUrl: receiptSvg({ pay: x.paymentMethod, total: x.total, sender, ref: randRef(), at: now }),
      timestamps: stamp(x, { paymentSubmittedAt: iso(now) }),
    }))
  }

  const timers: ReturnType<typeof setInterval>[] = []
  const resubmitTimers: ReturnType<typeof setTimeout>[] = []

  return {
    kind: 'mock',
    async loadBoard(): Promise<CashierBoard> {
      await delay(250)
      const columns = Object.fromEntries(
        (['pending_payment', 'payment_submitted', 'rejected', 'confirmed', 'preparing', 'ready', 'handed_over', 'recent'] as const).map(
          (c) => [c, [] as StaffOrder[]],
        ),
      ) as CashierBoard['columns']
      for (const o of orders.values()) columns[columnOf(o)].push(o)
      return { serverTime: new Date().toISOString(), columns }
    },
    async loadCalls() {
      await delay(150)
      return calls
    },
    async act(code, action, body) {
      await delay(300)
      const now = iso(Date.now())
      let res: StaffOrder | null = null
      if (action === 'confirm_payment')
        res = update(code, (o) => ({ ...o, status: 'confirmed', timestamps: stamp(o, { confirmedAt: now }) }))
      if (action === 'reject_payment') {
        const reason = String((body as { reason?: string })?.reason ?? '')
        res = update(code, (o) => ({ ...o, status: 'rejected', rejectReason: reason, timestamps: stamp(o, { rejectedAt: now }) }))
        // The customer fixes it and uploads again a little later.
        resubmitTimers.push(setTimeout(() => upload(code), 25_000))
      }
      if (action === 'arrived')
        res = update(code, (o) => ({
          ...o,
          status: o.status === 'confirmed' ? 'preparing' : o.status,
          timestamps: stamp(o, { arrivedAt: now, ...(o.status === 'confirmed' ? { preparingAt: now } : {}) }),
        }))
      if (action === 'handover')
        res = update(code, (o) => ({
          ...o,
          status: o.type === 'dine_in' ? 'served' : 'picked_up',
          timestamps: stamp(o, { completedAt: now }),
        }))
      if (action === 'record_payment') {
        const via = (body as { via?: StaffOrder['paidVia'] })?.via ?? 'cash'
        res = update(code, (o) => ({ ...o, paidVia: via, timestamps: stamp(o, { paidAt: now }) }))
      }
      if (action === 'mark_spam')
        res = update(code, (o) => ({ ...o, status: 'expired', actions: [], timestamps: stamp(o, { expiredAt: now }) }))
      if (!res) throw new Error('order not found')
      return res
    },
    async resolveCall(id) {
      await delay(200)
      const c = calls.find((x) => x.id === id)
      if (!c) throw new Error('call not found')
      const done = { ...c, resolvedAt: new Date().toISOString() }
      calls = calls.filter((x) => x.id !== id)
      listeners.forEach((l) => l.callResolved(done))
      return done
    },
    async getPayLater() {
      return payLaterOn
    },
    async setPayLater(enabled) {
      await delay(200)
      payLaterOn = enabled
      return payLaterOn
    },
    receiptSrc: (url) => url,
    subscribe(on) {
      listeners.add(on)
      queueMicrotask(() => on.live(true))
      if (listeners.size === 1) {
        // Customers keep coming.
        timers.push(
          setInterval(() => {
            const waiting = [...orders.values()].filter((o) => o.status === 'payment_submitted').length
            if (waiting < 6) newOrder(Math.random() < 0.75)
          }, 45_000),
        )
        // The kitchen finishes what it has been cooking for 4+ minutes.
        timers.push(
          setInterval(() => {
            const now = Date.now()
            for (const o of orders.values()) {
              const since = Date.parse(o.timestamps.preparingAt ?? o.timestamps.arrivedAt ?? o.timestamps.confirmedAt ?? '')
              if (o.inKitchen && o.status !== 'ready' && now - since > 4 * MIN) {
                update(o.code, (x) => ({ ...x, status: 'ready', timestamps: stamp(x, { readyAt: iso(now) }) }))
                break
              }
            }
            // The kitchen picks up confirmed orders.
            for (const o of orders.values()) {
              if (o.status === 'confirmed' && o.inKitchen)
                update(o.code, (x) => ({ ...x, status: 'preparing', timestamps: stamp(x, { preparingAt: iso(now) }) }))
            }
          }, 15_000),
        )
        // Now and then a table calls the waiter.
        timers.push(
          setInterval(() => {
            if (calls.length >= 3 || Math.random() < 0.5) return
            const type = pick(['waiter', 'bill'] as const)
            const c: TableCall = {
              id: `call-${Date.now()}`,
              tableNumber: 1 + Math.floor(Math.random() * 12),
              type,
              typeLabel: TABLE_CALL_LABEL_AR[type],
              createdAt: new Date().toISOString(),
              resolvedAt: null,
            }
            calls = [...calls, c]
            listeners.forEach((l) => l.callNew(c))
          }, 90_000),
        )
      }
      return () => {
        listeners.delete(on)
        if (listeners.size === 0) {
          timers.splice(0).forEach(clearInterval)
          resubmitTimers.splice(0).forEach(clearTimeout)
        }
      }
    },
    demoNewOrder: newOrder,
    demoUpload: upload,
  }
}
