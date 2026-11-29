/**
 * DEV/DEMO ONLY: fills today with a busy restaurant day for recording a demo video.
 *
 *   npm run db:seed:demo -w @baladna/api              ~40 orders in every state + 2 open table calls
 *   npm run db:seed:demo -w @baladna/api -- --live    same, then a new order every 60–90 s through the
 *                                                     real API (needs the API running), so the cashier
 *                                                     board chimes while you record. Ctrl-C to stop.
 *   npm run db:seed:demo -w @baladna/api -- --reset   removes everything this script added
 *
 * Every order it creates has is_demo = true. If the payment accounts are still the FAKE placeholders,
 * they are swapped for obvious sample numbers (1234-…, 0590 000 000) for the video and put back by
 * --reset. Refuses to run with NODE_ENV=production.
 */
import { crc32, deflateSync } from 'node:zlib'
import { FAKE_ACCOUNT_MARK, type PaymentAccount } from '@baladna/shared'
import { and, asc, eq, gte, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { config } from '../config'
import { insertOrder, type NewOrderItemRow } from '../modules/orders/orders.repository'
import { findSetting, upsertSetting } from '../modules/settings/settings.repository'
import { SETTING_KEYS } from '../modules/settings/settings.service'
import { LocalReceiptStorage } from '../storage/receipt-storage'
import { BUSINESS_DAY_START_HOUR, businessDate } from '../time'
import { db, sql } from './client'
import { items, orders, ratings, settings, tableCalls, tables } from './schema'

if (config.NODE_ENV === 'production') {
  console.error('seed-demo: refusing to run in production.')
  await sql.end()
  process.exit(1)
}

const args = new Set(process.argv.slice(2))
const API_URL = (process.env.API_URL ?? `http://localhost:${config.PORT}`).replace(/\/+$/, '')
const STATE_KEY = 'demo_state'
const storage = new LocalReceiptStorage(config.RECEIPTS_DIR)

const DemoState = z.object({
  callIds: z.array(z.string()).default([]),
  paymentBackup: z.unknown().optional(),
})
type DemoState = z.infer<typeof DemoState>

async function readState(): Promise<DemoState> {
  const parsed = DemoState.safeParse((await findSetting(db, STATE_KEY)) ?? {})
  return parsed.success ? parsed.data : { callIds: [] }
}

// ── Sample people ───────────────────────────────────────────────────────────
const NAMES = [
  'أبو محمد',
  'سامي العطار',
  'أحمد الشوا',
  'محمد حلس',
  'رامي أبو شعبان',
  'يوسف الغلاييني',
  'خالد عاشور',
  'إياد السقا',
  'منى الحلو',
  'هبة الريس',
  'نور الصوراني',
  'علا أبو رمضان',
  'عمر الخضري',
  'فادي الطويل',
  'محمود سكيك',
  'ليلى الجمل',
  'حسام البنا',
  'أبو العبد',
  'سارة الكرد',
  'باسل مهنا',
  'تامر الشرفا',
  'ريم عياد',
]
const NOTES = [
  'بدون بصل لو سمحت',
  'زيادة ثومية',
  'الساندويش الثاني بدون مخلل',
  'حار شوي',
  'صوص على جنب',
  'بدون مايونيز للصغير',
  'بسرعة الله يخليكم',
]
const REJECT_REASONS = ['المبلغ ناقص', 'ما وصلنا التحويل']
/** Private feedback on finished orders, weighted towards happy customers like a real day. */
const RATINGS: [number, string | null][] = [
  [5, 'الشاورما زاكية كتير، والخدمة سريعة 👌'],
  [5, 'أحلى فرشوحة بغزة'],
  [5, null],
  [5, 'الطلب من الجوال سهل كتير'],
  [4, 'الأكل ممتاز بس استنينا شوي'],
  [4, null],
  [4, 'الكريسبي طيب، بدنا ثومية أكثر'],
  [3, 'الأكل منيح بس كان بارد شوي'],
  [2, 'الطلب تأخر أكثر من نص ساعة'],
  [1, 'نسيوا الصوص والساندويش كان ناقص'],
]

let seq = 0
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!
const rnd = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1))
const chance = (p: number) => Math.random() < p
const nextName = () => NAMES[seq++ % NAMES.length]!
const phone = () => `05${pick(['9', '6'])}${String(rnd(1000000, 9999999))}`
const ref4 = () => String(rnd(1000, 9999))
const min = (m: number) => m * 60_000

// ── A fake transfer notice (PNG drawn by hand: no image libraries) ──────────
function receiptPng(method: 'bop' | 'palpay'): Buffer {
  const W = 360
  const H = 640
  const px = Buffer.alloc(W * H * 3, 0xff)
  const rect = (x: number, y: number, w: number, h: number, [r, g, b]: number[]) => {
    for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++)
      for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) {
        const i = (yy * W + xx) * 3
        px[i] = r!
        px[i + 1] = g!
        px[i + 2] = b!
      }
  }
  const circle = (cx: number, cy: number, rad: number, c: number[]) => {
    for (let y = cy - rad; y <= cy + rad; y++)
      for (let x = cx - rad; x <= cx + rad; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= rad * rad) rect(x, y, 1, 1, c)
  }
  const brand = method === 'bop' ? [63, 122, 89] : [117, 99, 176]
  const grey = [214, 211, 205]
  const dark = [70, 66, 60]
  rect(0, 0, W, H, [245, 244, 240])
  rect(0, 0, W, 96, brand)
  rect(24, 36, 120, 14, [255, 255, 255])
  rect(24, 60, 70, 10, [225, 235, 228])
  rect(20, 120, W - 40, 470, [255, 255, 255])
  circle(W / 2, 190, 38, brand)
  for (let t = 0; t < 6; t++) {
    rect(W / 2 - 18 + t * 2, 190 + t * 2, 4, 4, [255, 255, 255])
    rect(W / 2 - 6 + t * 4, 202 - t * 5, 4, 4, [255, 255, 255])
  }
  rect(W / 2 - 70, 252, 140, 22, dark)
  for (let i = 0; i < 6; i++) {
    const y = 310 + i * 42
    rect(44, y, rnd(80, 120), 10, grey)
    rect(W - 44 - 110, y, 110, 10, i === 2 ? brand : dark)
    rect(40, y + 26, W - 80, 1, [236, 234, 229])
  }
  rect(40, 560, W - 80, 14, grey)

  const raw = Buffer.alloc((W * 3 + 1) * H)
  for (let y = 0; y < H; y++) px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3)
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(td) >>> 0)
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(W, 0)
  ihdr.writeUInt32BE(H, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ── Menu lines priced like the server does ──────────────────────────────────
type MenuItem = Awaited<ReturnType<typeof loadMenu>>[number]
async function loadMenu() {
  const rows = await db.query.items.findMany({
    where: eq(items.isAvailable, true),
    with: { variants: true, addons: true, category: true },
  })
  return rows.filter((i) => i.variants.length > 0 && i.category.isActive)
}

function randomLines(menu: MenuItem[]) {
  const lines: NewOrderItemRow[] = []
  const api: { itemId: string; variantId: string; qty: number; addonIds: string[]; note?: string }[] = []
  const count = pick([1, 1, 2, 2, 2, 3, 3, 4])
  for (let i = 0; i < count; i++) {
    const it = pick(menu)
    const v = pick(it.variants)
    const addons = it.addons.filter((a) => a.isAvailable && chance(0.25)).slice(0, 2)
    const qty = pick([1, 1, 1, 2, 2, 3])
    const note = chance(0.12) ? pick(NOTES) : undefined
    lines.push({
      itemId: it.id,
      variantId: v.id,
      itemNameAr: it.nameAr,
      variantLabel: v.label,
      qty,
      unitPrice: v.price + addons.reduce((s, a) => s + a.price, 0),
      addonsJson: addons.map((a) => ({ id: a.id, name: a.name, price: a.price })),
      note: note ?? null,
    })
    api.push({ itemId: it.id, variantId: v.id, qty, addonIds: addons.map((a) => a.id), ...(note ? { note } : {}) })
  }
  return { lines, api, total: lines.reduce((s, l) => s + l.unitPrice * l.qty, 0) }
}

// ── The busy day ────────────────────────────────────────────────────────────
type Status = typeof orders.$inferInsert.status
type Plan = {
  status: NonNullable<Status>
  ageMin: [number, number]
  n: number
  payLater?: boolean
  preorderWaiting?: boolean
}

/** How many orders in each state, and how long ago they were placed. Active ones are recent. */
const PLAN: Plan[] = [
  { status: 'closed', ageMin: [70, 170], n: 12 },
  { status: 'expired', ageMin: [45, 140], n: 3 },
  { status: 'served', ageMin: [28, 55], n: 3 },
  { status: 'picked_up', ageMin: [28, 55], n: 2 },
  { status: 'ready', ageMin: [16, 30], n: 3 },
  { status: 'preparing', ageMin: [8, 22], n: 4 },
  { status: 'preparing', ageMin: [10, 20], n: 1, payLater: true },
  { status: 'confirmed', ageMin: [3, 10], n: 3 },
  { status: 'confirmed', ageMin: [4, 8], n: 1, payLater: true },
  { status: 'confirmed', ageMin: [5, 15], n: 1, preorderWaiting: true },
  { status: 'payment_submitted', ageMin: [1, 7], n: 5 },
  { status: 'rejected', ageMin: [6, 14], n: 2 },
  { status: 'pending_payment', ageMin: [0, 6], n: 4 },
]

async function seedDay() {
  const menu = await loadMenu()
  if (menu.length === 0) throw new Error('menu is empty: run npm run db:seed first')
  const allTables = await db.select().from(tables).where(eq(tables.isActive, true)).orderBy(asc(tables.number))
  if (allTables.length === 0) throw new Error('no tables: run npm run db:seed:ordering first')

  const now = Date.now()
  const today = businessDate(new Date(now))
  // Never reach back into the previous business day (it starts at 05:00 Gaza time).
  const sinceDayStart = (() => {
    const [h, m] = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Gaza',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date(now))
      .split(':')
      .map(Number)
    return (h! * 60 + m! - BUSINESS_DAY_START_HOUR * 60 + 1440) % 1440
  })()

  const jobs = PLAN.flatMap((p) =>
    Array.from({ length: p.n }, () => ({ ...p, age: Math.min(rnd(...p.ageMin), Math.max(0, sinceDayStart - 1)) })),
  )
  jobs.sort((a, b) => b.age - a.age) // oldest first, so codes follow the clock

  let made = 0
  for (const j of jobs) {
    const created = new Date(now - min(j.age) - rnd(0, 50) * 1000)
    const at = (offsetMin: number) =>
      new Date(Math.min(now - 5_000, created.getTime() + min(offsetMin) + rnd(0, 40) * 1000))
    const type = j.payLater
      ? 'dine_in'
      : j.preorderWaiting
        ? 'preorder'
        : pick(['dine_in', 'dine_in', 'dine_in', 'pickup', 'preorder'] as const)
    const { lines, total } = randomLines(menu)
    const method = pick(['bop', 'bop', 'palpay'] as const)
    const name = nextName()
    const table = type === 'dine_in' ? pick(allTables.slice(0, 10)) : null

    const s = j.status
    const paid = !['pending_payment', 'expired'].includes(s) && !j.payLater
    const submitted = paid || s === 'rejected'
    const confirmed = ['confirmed', 'preparing', 'ready', 'served', 'picked_up', 'closed'].includes(s)
    let finalStatus = s
    if (type !== 'dine_in' && s === 'served') finalStatus = 'picked_up'
    if (type === 'dine_in' && s === 'picked_up') finalStatus = 'served'

    let proof: string | null = null
    if (submitted && chance(0.85))
      proof = await storage.put({ data: receiptPng(method), contentType: 'image/png', ext: 'png' })

    const row = await insertOrder(
      db,
      {
        businessDate: today,
        type,
        tableId: table?.id ?? null,
        customerName: type === 'dine_in' ? (chance(0.6) ? name : null) : name,
        phone: type === 'dine_in' ? null : phone(),
        pickupTime: type === 'pickup' ? new Date(created.getTime() + min(rnd(20, 45))) : null,
        status: finalStatus,
        total,
        note: chance(0.15) ? pick(NOTES) : null,
        paymentMethod: method,
        paymentSender: submitted ? (chance(0.7) ? name : pick(NAMES)) : null,
        paymentRef: submitted && chance(0.7) ? ref4() : null,
        paymentProofUrl: proof,
        rejectReason: s === 'rejected' ? pick(REJECT_REASONS) : null,
        payLater: Boolean(j.payLater),
        paidVia: s === 'closed' && chance(0.15) ? 'cash' : null,
        isDemo: true,
        createdAt: created,
        paymentDeadline: new Date(created.getTime() + min(20)),
        paymentSubmittedAt: submitted ? at(rnd(1, 4)) : null,
        rejectedAt: s === 'rejected' ? at(5) : null,
        expiredAt: s === 'expired' ? new Date(created.getTime() + min(20)) : null,
        confirmedAt: confirmed || j.payLater ? at(rnd(2, 5)) : null,
        arrivedAt: type === 'preorder' && confirmed && !j.preorderWaiting ? at(6) : null,
        preparingAt: ['preparing', 'ready', 'served', 'picked_up', 'closed'].includes(s) ? at(rnd(6, 8)) : null,
        readyAt: ['ready', 'served', 'picked_up', 'closed'].includes(s) ? at(rnd(14, 18)) : null,
        completedAt: ['served', 'picked_up', 'closed'].includes(s) ? at(rnd(20, 26)) : null,
        closedAt: s === 'closed' ? at(rnd(40, 60)) : null,
      },
      lines,
    )
    if (['served', 'picked_up', 'closed'].includes(finalStatus) && chance(0.7)) {
      const [stars, comment] = pick(RATINGS)
      await db.insert(ratings).values({ orderId: row.id, stars, comment, createdAt: at(rnd(30, 70)) })
    }
    made++
  }
  return made
}

async function seedCalls(state: DemoState) {
  const ts = await db
    .select()
    .from(tables)
    .where(inArray(tables.number, [4, 7]))
  for (const [number, type, ago] of [
    [4, 'waiter', 2],
    [7, 'bill', 1],
  ] as const) {
    const t = ts.find((x) => x.number === number)
    if (!t) continue
    const [row] = await db
      .insert(tableCalls)
      .values({ tableId: t.id, type, createdAt: new Date(Date.now() - min(ago)) })
      .onConflictDoNothing()
      .returning({ id: tableCalls.id })
    if (row) state.callIds.push(row.id)
  }
}

const SAMPLE_ACCOUNTS: PaymentAccount[] = [
  { method: 'bop', label: 'بنك فلسطين', accountNumber: '1234-567890-00', accountHolder: 'مطعم بلدنا' },
  { method: 'palpay', label: 'PalPay', accountNumber: '0590 000 000', accountHolder: 'مطعم بلدنا' },
]

/** Only replaces the FAKE placeholders; real numbers typed in by the owner are left alone. */
async function sampleAccounts(state: DemoState) {
  const current = await findSetting(db, SETTING_KEYS.paymentMethods)
  const list = Array.isArray(current) ? (current as PaymentAccount[]) : []
  const fake =
    list.length === 0 ||
    list.some((m) => FAKE_ACCOUNT_MARK.test(m.accountNumber) || FAKE_ACCOUNT_MARK.test(m.accountHolder))
  if (!fake) return false
  if (state.paymentBackup === undefined) state.paymentBackup = current ?? null
  await upsertSetting(db, SETTING_KEYS.paymentMethods, SAMPLE_ACCOUNTS)
  return true
}

async function reset() {
  const state = await readState()
  const demo = await db
    .select({ id: orders.id, proof: orders.paymentProofUrl })
    .from(orders)
    .where(eq(orders.isDemo, true))
  for (const o of demo) if (o.proof) await storage.delete(o.proof)
  if (demo.length) await db.delete(orders).where(eq(orders.isDemo, true))
  if (state.callIds.length) await db.delete(tableCalls).where(inArray(tableCalls.id, state.callIds))
  if (state.paymentBackup !== undefined) {
    if (state.paymentBackup === null) await db.delete(settings).where(eq(settings.key, SETTING_KEYS.paymentMethods))
    else await upsertSetting(db, SETTING_KEYS.paymentMethods, state.paymentBackup)
  }
  await db.delete(settings).where(eq(settings.key, STATE_KEY))
  console.log(
    `demo removed: ${demo.length} orders, ${state.callIds.length} table calls` +
      (state.paymentBackup !== undefined ? ', payment accounts restored' : ''),
  )
}

// ── Live: real orders through the API, so the boards chime ──────────────────
async function live() {
  const menu = await loadMenu()
  const ts = await db.select().from(tables).where(eq(tables.isActive, true)).orderBy(asc(tables.number))
  const every = Number([...args].find((a) => a.startsWith('--every='))?.slice(8)) || 75
  console.log(`\nlive: a new order every ~${every}s via ${API_URL}. Ctrl-C to stop.`)
  let stop = false
  process.on('SIGINT', () => (stop = true))

  while (!stop) {
    try {
      const type = pick(['dine_in', 'dine_in', 'pickup', 'preorder'] as const)
      const { api } = randomLines(menu)
      const name = nextName()
      const method = pick(['bop', 'palpay'] as const)
      const body =
        type === 'dine_in'
          ? { type, tableToken: pick(ts.slice(0, 10)).qrToken, customerName: chance(0.5) ? name : undefined }
          : type === 'pickup'
            ? {
                type,
                customerName: name,
                phone: phone(),
                pickupTime: new Date(Date.now() + min(rnd(25, 40))).toISOString(),
              }
            : { type, customerName: name, phone: phone() }
      const res = await fetch(`${API_URL}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...body, paymentMethod: method, items: api }),
      })
      const data = (await res.json()) as {
        order?: { code: string; total: number }
        accessToken?: string
        message?: string
      }
      if (!res.ok || !data.order) throw new Error(data.message ?? `HTTP ${res.status}`)
      const { code } = data.order
      await db
        .update(orders)
        .set({ isDemo: true })
        .where(and(eq(orders.code, code), gte(orders.createdAt, new Date(Date.now() - min(2)))))
      console.log(`  + ${code}  ${type}  ${data.order.total} ₪`)

      // Most customers pay a little later; their notice lands in "للتأكيد" with another chime.
      if (chance(0.75)) {
        await new Promise((r) => setTimeout(r, rnd(12, 25) * 1000))
        const form = new FormData()
        form.append('paymentSender', name)
        form.append('paymentRef', ref4())
        if (chance(0.85))
          form.append('receipt', new Blob([new Uint8Array(receiptPng(method))], { type: 'image/png' }), 'r.png')
        const up = await fetch(`${API_URL}/orders/${code}/receipt`, {
          method: 'POST',
          headers: { 'x-order-token': data.accessToken! },
          body: form,
        })
        console.log(`    ${code} ${up.ok ? 'sent the payment notice' : `notice failed (${up.status})`}`)
      }
    } catch (e) {
      console.log(`  ! ${(e as Error).message} (is the API running on ${API_URL}?)`)
    }
    const wait = rnd(Math.round(every * 0.8), Math.round(every * 1.2)) * 1000
    for (let t = 0; t < wait && !stop; t += 500) await new Promise((r) => setTimeout(r, 500))
  }
}

try {
  if (args.has('--reset')) {
    await reset()
  } else {
    const state = await readState()
    const existing = await db.select({ id: orders.id }).from(orders).where(eq(orders.isDemo, true)).limit(1)
    if (existing.length && !args.has('--live')) {
      console.log('demo data is already there. Run with --reset first to start a fresh day.')
    } else if (!existing.length) {
      const made = await seedDay()
      await seedCalls(state)
      const swapped = await sampleAccounts(state)
      await upsertSetting(db, STATE_KEY, state)
      const open = await db.select({ id: tableCalls.id }).from(tableCalls).where(isNull(tableCalls.resolvedAt))
      console.log(
        `busy day ready: ${made} orders, ${open.length} open table calls${swapped ? ', sample payment accounts for the video' : ''}`,
      )
      console.log('undo everything with: npm run db:seed:demo -w @baladna/api -- --reset')
    }
    if (args.has('--live')) await live()
  }
} finally {
  await sql.end()
}
