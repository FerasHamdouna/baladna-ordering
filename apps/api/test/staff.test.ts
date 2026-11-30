/**
 * End-to-end tests for the staff side (login, cashier board, kitchen, table calls, realtime)
 * against the database in DATABASE_URL. Needs the menu + ordering seed (npm run db:seed).
 * Creates its own staff with private test PINs and deletes everything it created afterwards.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import {
  AdminRatings,
  CashierBoard,
  KitchenBoard,
  KitchenOrder,
  OrderPublic,
  StaffOrder,
  TableCall,
} from '@baladna/shared'
import { and, eq, gte, inArray } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { io as ioClient, type Socket } from 'socket.io-client'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { items, orders, staff, tableCalls, tables } from '../src/db/schema'
import { hashPin } from '../src/modules/staff/pin'
import { LocalReceiptStorage } from '../src/storage/receipt-storage'
import { businessDate } from '../src/time'

/** Order codes restart every day: only touch orders this run created, never an earlier day's. */
const RUN_START = new Date(Date.now() - 1000)
const ours = (code: string) => and(eq(orders.code, code), gte(orders.createdAt, RUN_START))

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)])
const PINS = { cashier: '730101', kitchen: '730202', admin: '730303' } as const

let app: FastifyInstance
let base: string
let receiptsDir: string
let tableToken: string
let table2Token: string
let item: { id: string; variantId: string }
const createdCodes: string[] = []
const staffIds: string[] = []
const tokens = { cashier: '', kitchen: '', admin: '' }

type Res = { status: number; body: any; headers: Headers }

async function req(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...opts.headers },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers } as Res
}
const bearer = (t: string) => ({ authorization: `Bearer ${t}` })
const asStaff = (role: keyof typeof tokens, method: string, path: string, body?: unknown) =>
  req(method, path, { body, headers: bearer(tokens[role]) })

async function placeOrder(body: Record<string, unknown>) {
  app.rateLimits.create.reset()
  const res = await req('POST', '/orders', {
    body: { paymentMethod: 'bop', items: [{ itemId: item.id, variantId: item.variantId, qty: 1 }], ...body },
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  createdCodes.push(res.body.order.code)
  return res.body as { order: OrderPublic; accessToken: string }
}

async function pay(code: string, token: string) {
  const form = new FormData()
  form.append('paymentSender', 'Feras H')
  form.append('paymentRef', '4821')
  form.append('receipt', new Blob([new Uint8Array(JPEG)], { type: 'image/jpeg' }), 'r.jpg')
  const res = await fetch(`${base}/orders/${code}/receipt`, {
    method: 'POST',
    headers: { 'x-order-token': token },
    body: form,
  })
  assert.equal(res.status, 200, await res.clone().text())
  return (await res.json()) as OrderPublic
}

const dineIn = () => placeOrder({ type: 'dine_in', tableToken })
// A fresh number each time: a phone may hold only 3 unpaid orders at once (abuse.ts).
let phoneSeq = 100
const preorder = () => placeOrder({ type: 'preorder', customerName: 'سامي', phone: `0599000${phoneSeq++}` })

function connect(auth: Record<string, unknown> = {}): Promise<Socket> {
  const s = ioClient(base, { transports: ['websocket'], reconnection: false, auth })
  return new Promise((resolve, reject) => {
    s.once('connect', () => resolve(s))
    s.once('connect_error', (e) => {
      s.close()
      reject(e)
    })
  })
}
/** Resolves with the first `event` payload matching `pred`. */
function nextEvent<T = any>(s: Socket, event: string, pred: (p: T) => boolean = () => true, ms = 5000) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms)
    const on = (p: T) => {
      if (!pred(p)) return
      clearTimeout(timer)
      s.off(event, on)
      resolve(p)
    }
    s.on(event, on)
  })
}

before(async () => {
  receiptsDir = await mkdtemp(join(tmpdir(), 'baladna-staff-'))
  app = await buildApp({ config, db, storage: new LocalReceiptStorage(receiptsDir) }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  const ts = await db
    .select()
    .from(tables)
    .where(inArray(tables.number, [1, 2]))
  assert.equal(ts.length, 2, 'run npm run db:seed:ordering first')
  tableToken = ts.find((t) => t.number === 1)!.qrToken
  table2Token = ts.find((t) => t.number === 2)!.qrToken
  const it = await db.query.items.findFirst({ where: eq(items.isAvailable, true), with: { variants: true } })
  assert.ok(it && it.variants.length > 0, 'run npm run db:seed first')
  item = { id: it.id, variantId: it.variants[0]!.id }

  const stamp = Date.now()
  for (const role of ['cashier', 'kitchen', 'admin'] as const) {
    const [row] = await db
      .insert(staff)
      .values({ name: `test-${role}-${stamp}`, role, pinHash: await hashPin(PINS[role]) })
      .returning()
    staffIds.push(row!.id)
    const res = await req('POST', '/staff/login', { body: { pin: PINS[role] } })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    tokens[role] = res.body.token
  }
  // Clear any open calls on table 2 left by earlier runs, so "new call" is really new.
  const [t2] = ts.filter((t) => t.number === 2)
  await db.delete(tableCalls).where(eq(tableCalls.tableId, t2!.id))
})

beforeEach(() => app.rateLimits.staffLogin.reset())

after(async () => {
  if (createdCodes.length)
    await db.delete(orders).where(and(inArray(orders.code, createdCodes), gte(orders.createdAt, RUN_START)))
  if (staffIds.length) {
    await db.delete(tableCalls).where(inArray(tableCalls.resolvedBy, staffIds))
    await db.delete(staff).where(inArray(staff.id, staffIds))
  }
  await app.close()
  await sql.end()
  await rm(receiptsDir, { recursive: true, force: true })
})

describe('staff auth', () => {
  test('login sets an httpOnly cookie and returns a bearer token', async () => {
    const res = await req('POST', '/staff/login', { body: { pin: PINS.cashier } })
    assert.equal(res.status, 200)
    assert.equal(res.body.staff.role, 'cashier')
    assert.ok(Date.parse(res.body.expiresAt) > Date.now())
    const cookie = res.headers.get('set-cookie')!
    assert.match(cookie, /^baladna_staff=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+/)

    const viaCookie = await req('GET', '/staff/me', { headers: { cookie: cookie.split(';')[0]! } })
    assert.equal(viaCookie.status, 200)
    assert.equal(viaCookie.body.role, 'cashier')
    const viaBearer = await req('GET', '/staff/me', { headers: bearer(res.body.token) })
    assert.equal(viaBearer.body.id, res.body.staff.id)
  })

  test('wrong PIN is 401; malformed PIN is 400', async () => {
    assert.equal((await req('POST', '/staff/login', { body: { pin: '000999' } })).status, 401)
    assert.equal((await req('POST', '/staff/login', { body: { pin: '12' } })).status, 400)
    assert.equal((await req('GET', '/staff/me')).status, 401)
    assert.equal((await req('GET', '/staff/me', { headers: bearer('forged.token') })).status, 401)
  })

  test('locks out an IP after repeated failures, even for the right PIN', async () => {
    for (let i = 0; i < config.STAFF_LOGIN_MAX_FAILURES; i++) {
      assert.equal((await req('POST', '/staff/login', { body: { pin: '000999' } })).status, 401)
    }
    const locked = await req('POST', '/staff/login', { body: { pin: PINS.cashier } })
    assert.equal(locked.status, 429)
    assert.equal(locked.body.error, 'login_locked')
    assert.ok(Number(locked.headers.get('retry-after')) > 0)
  })

  test('cookie writes from a foreign origin are refused (CSRF)', async () => {
    const login = await req('POST', '/staff/login', { body: { pin: PINS.cashier } })
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!
    const res = await req('POST', '/staff/orders/B-999/close', {
      headers: { cookie, origin: 'https://evil.example' },
    })
    assert.equal(res.status, 403)
    assert.equal(res.body.error, 'bad_origin')
  })

  test('logout revokes the session', async () => {
    const login = await req('POST', '/staff/login', { body: { pin: PINS.admin } })
    const t = login.body.token
    assert.equal((await req('POST', '/staff/logout', { headers: bearer(t) })).status, 200)
    assert.equal((await req('GET', '/staff/me', { headers: bearer(t) })).status, 401)
    // A fresh login works again.
    const again = await req('POST', '/staff/login', { body: { pin: PINS.admin } })
    assert.equal(again.status, 200)
    tokens.admin = again.body.token
  })
})

describe('role guard', () => {
  test('kitchen cannot confirm payment or see the cashier board; cashier cannot use the kitchen', async () => {
    const o = await dineIn()
    await pay(o.order.code, o.accessToken)
    const res = await asStaff('kitchen', 'POST', `/staff/orders/${o.order.code}/confirm-payment`)
    assert.equal(res.status, 403)
    assert.equal(res.body.error, 'forbidden')
    assert.equal((await asStaff('kitchen', 'GET', '/staff/orders/board')).status, 403)
    assert.equal((await asStaff('cashier', 'GET', '/staff/kitchen')).status, 403)
    assert.equal((await asStaff('cashier', 'POST', `/staff/orders/${o.order.code}/start`)).status, 403)
  })

  test('a customer (order token, no session) cannot call staff routes', async () => {
    const o = await dineIn()
    const headers = { 'x-order-token': o.accessToken }
    assert.equal((await req('GET', '/staff/orders/board', { headers })).status, 401)
    assert.equal((await req('POST', `/staff/orders/${o.order.code}/confirm-payment`, { headers })).status, 401)
    assert.equal((await req('GET', '/staff/table-calls', { headers })).status, 401)
  })

  test('admin can do both sides', async () => {
    assert.equal((await asStaff('admin', 'GET', '/staff/orders/board')).status, 200)
    assert.equal((await asStaff('admin', 'GET', '/staff/kitchen')).status, 200)
  })
})

describe('order lifecycle', () => {
  test('confirm → kitchen sees it → start → ready → handover → close, with timestamps', async () => {
    const o = await dineIn()
    const code = o.order.code
    await pay(code, o.accessToken)

    const board = CashierBoard.parse((await asStaff('cashier', 'GET', '/staff/orders/board')).body)
    const card = board.columns.payment_submitted.find((x) => x.code === code)
    assert.ok(card, 'in payment_submitted')
    assert.equal(card.tableNumber, 1)
    assert.equal(card.paymentSender, 'Feras H')
    assert.equal(card.paymentRef, '4821')
    assert.deepEqual(card.actions, ['confirm_payment', 'reject_payment', 'mark_spam'])
    assert.ok(card.receiptUrl)
    const img = await fetch(base + card.receiptUrl)
    assert.equal(img.status, 200)
    assert.equal(img.headers.get('content-type'), 'image/jpeg')

    const confirmed = StaffOrder.parse((await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)).body)
    assert.equal(confirmed.status, 'confirmed')
    assert.ok(confirmed.timestamps.confirmedAt)
    assert.equal(confirmed.inKitchen, true)
    const [row] = await db.select().from(orders).where(ours(code))
    assert.equal(row!.paymentReviewedBy, staffIds[0], 'audit: who confirmed')

    const kitchen = KitchenBoard.parse((await asStaff('kitchen', 'GET', '/staff/kitchen')).body)
    const k = kitchen.confirmed.find((x) => x.code === code)
    assert.ok(k, 'kitchen sees the confirmed order')
    assert.equal(k.tableNumber, 1)
    assert.equal(k.items.length, 1)
    assert.equal(k.minutesSinceConfirmed, 0)
    assert.ok(!('total' in k), 'no prices in the kitchen view')

    const started = await asStaff('kitchen', 'POST', `/staff/orders/${code}/start`)
    assert.equal(started.status, 200)
    assert.equal(started.body.status, 'preparing')
    assert.ok(started.body.timestamps.preparingAt)

    const ready = await asStaff('kitchen', 'POST', `/staff/orders/${code}/ready`)
    assert.equal(ready.body.status, 'ready')
    assert.ok(ready.body.timestamps.readyAt)

    // Kitchen cannot hand over; cashier can.
    assert.equal((await asStaff('kitchen', 'POST', `/staff/orders/${code}/handover`)).status, 403)
    const handed = await asStaff('cashier', 'POST', `/staff/orders/${code}/handover`)
    assert.equal(handed.body.status, 'served', 'dine-in → served')
    assert.ok(handed.body.timestamps.completedAt)
    assert.equal(handed.body.inKitchen, false)

    const closed = await asStaff('cashier', 'POST', `/staff/orders/${code}/close`)
    assert.equal(closed.body.status, 'closed')
    assert.ok(closed.body.timestamps.closedAt)

    const again = await asStaff('cashier', 'POST', `/staff/orders/${code}/close`)
    assert.equal(again.status, 409)
    assert.equal(again.body.error, 'invalid_transition')

    const after = CashierBoard.parse((await asStaff('cashier', 'GET', '/staff/orders/board')).body)
    assert.ok(
      after.columns.recent.some((x) => x.code === code),
      'closed order in recent',
    )
    const customer = OrderPublic.parse((await req('GET', `/orders/${code}`)).body)
    assert.equal(customer.status, 'closed')
  })

  test('pickup hands over as picked_up', async () => {
    const o = await placeOrder({
      type: 'pickup',
      customerName: 'ليلى',
      phone: '0599000222',
      pickupTime: new Date(Date.now() + 30 * 60_000).toISOString(),
    })
    const code = o.order.code
    await pay(code, o.accessToken)
    await asStaff('admin', 'POST', `/staff/orders/${code}/confirm-payment`)
    await asStaff('admin', 'POST', `/staff/orders/${code}/start`)
    await asStaff('admin', 'POST', `/staff/orders/${code}/ready`)
    const res = await asStaff('admin', 'POST', `/staff/orders/${code}/handover`)
    assert.equal(res.body.status, 'picked_up')
  })

  test('cannot confirm before the customer paid', async () => {
    const o = await dineIn()
    const res = await asStaff('cashier', 'POST', `/staff/orders/${o.order.code}/confirm-payment`)
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'invalid_transition')
    assert.equal((await asStaff('cashier', 'POST', '/staff/orders/B-99999/confirm-payment')).status, 404)
  })

  test('reject needs a reason; the customer sees it and can re-upload', async () => {
    const o = await dineIn()
    const code = o.order.code
    await pay(code, o.accessToken)

    assert.equal((await asStaff('cashier', 'POST', `/staff/orders/${code}/reject-payment`, {})).status, 400)
    const rejected = await asStaff('cashier', 'POST', `/staff/orders/${code}/reject-payment`, {
      reason: 'المبلغ ناقص',
    })
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body))
    assert.equal(rejected.body.status, 'rejected')
    assert.equal(rejected.body.rejectReason, 'المبلغ ناقص')
    assert.ok(rejected.body.timestamps.rejectedAt)

    const seen = OrderPublic.parse((await req('GET', `/orders/${code}`)).body)
    assert.equal(seen.status, 'rejected')
    assert.equal(seen.rejectReason, 'المبلغ ناقص')

    const again = await pay(code, o.accessToken)
    assert.equal(again.status, 'payment_submitted')
    assert.equal(again.rejectReason, null)
    const confirmed = await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)
    assert.equal(confirmed.body.status, 'confirmed')
  })

  test('pay after eating: dine-in only, cashier accepts, records payment, then close', async () => {
    const pre = await preorder()
    const notDine = await req('POST', `/orders/${pre.order.code}/pay-later`, {
      headers: { 'x-order-token': pre.accessToken },
    })
    assert.equal(notDine.status, 409)
    assert.equal(notDine.body.error, 'pay_later_dine_in_only')

    const o = await dineIn()
    const code = o.order.code
    const headers = { 'x-order-token': o.accessToken }
    assert.equal((await req('POST', `/orders/${code}/pay-later`)).status, 401)
    const chosen = await req('POST', `/orders/${code}/pay-later`, { headers })
    assert.equal(chosen.status, 200, JSON.stringify(chosen.body))
    assert.equal(chosen.body.status, 'payment_submitted')
    assert.equal(chosen.body.payLater, true)

    const confirmed = await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)
    assert.equal(confirmed.body.status, 'confirmed')
    assert.ok(confirmed.body.actions.includes('record_payment'))
    await asStaff('kitchen', 'POST', `/staff/orders/${code}/start`)
    await asStaff('kitchen', 'POST', `/staff/orders/${code}/ready`)
    const served = await asStaff('cashier', 'POST', `/staff/orders/${code}/handover`)
    assert.equal(served.body.status, 'served')
    assert.ok(!served.body.actions.includes('close'), 'cannot close before paying')
    const early = await asStaff('cashier', 'POST', `/staff/orders/${code}/close`)
    assert.equal(early.status, 409)
    assert.equal(early.body.error, 'not_paid')

    assert.equal(
      (await asStaff('cashier', 'POST', `/staff/orders/${code}/record-payment`, { via: 'card' })).status,
      400,
    )
    const paid = await asStaff('cashier', 'POST', `/staff/orders/${code}/record-payment`, { via: 'cash' })
    assert.equal(paid.status, 200, JSON.stringify(paid.body))
    assert.equal(paid.body.paidVia, 'cash')
    assert.ok(paid.body.timestamps.paidAt)
    assert.ok(paid.body.actions.includes('close'))
    assert.equal((await asStaff('cashier', 'POST', `/staff/orders/${code}/close`)).body.status, 'closed')

    // The restaurant can switch it off; customers then get a clear refusal.
    const off = await asStaff('cashier', 'POST', '/staff/settings/pay-later', { enabled: false })
    assert.deepEqual(off.body, { enabled: false })
    assert.equal((await req('GET', '/settings/payment')).body.payLaterEnabled, false)
    const o2 = await dineIn()
    const refused = await req('POST', `/orders/${o2.order.code}/pay-later`, {
      headers: { 'x-order-token': o2.accessToken },
    })
    assert.equal(refused.body.error, 'pay_later_disabled')
    await asStaff('cashier', 'POST', '/staff/settings/pay-later', { enabled: true })
  })

  test('paid without a photo: the sender name alone is enough', async () => {
    const o = await dineIn()
    const form = new FormData()
    form.append('paymentSender', 'محمد أحمد')
    const res = await fetch(`${base}/orders/${o.order.code}/receipt`, {
      method: 'POST',
      headers: { 'x-order-token': o.accessToken },
      body: form,
    })
    assert.equal(res.status, 200, await res.clone().text())
    const body = (await res.json()) as OrderPublic
    assert.equal(body.status, 'payment_submitted')
  })

  test('a preorder stays out of the kitchen until arrived', async () => {
    const o = await preorder()
    const code = o.order.code
    await pay(code, o.accessToken)
    const confirmed = await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)
    assert.equal(confirmed.body.inKitchen, false)
    assert.deepEqual(confirmed.body.actions, ['arrived'])

    const k1 = KitchenBoard.parse((await asStaff('kitchen', 'GET', '/staff/kitchen')).body)
    assert.ok(!k1.confirmed.some((x) => x.code === code), 'hidden before arrival')
    const early = await asStaff('kitchen', 'POST', `/staff/orders/${code}/start`)
    assert.equal(early.status, 409)
    assert.equal(early.body.error, 'not_arrived')

    const arrived = await asStaff('cashier', 'POST', `/staff/orders/${code}/arrived`, { tableNumber: 2 })
    assert.equal(arrived.status, 200, JSON.stringify(arrived.body))
    assert.ok(arrived.body.timestamps.arrivedAt)
    assert.equal(arrived.body.tableNumber, 2)
    assert.equal(arrived.body.inKitchen, true)

    const k2 = KitchenBoard.parse((await asStaff('kitchen', 'GET', '/staff/kitchen')).body)
    assert.ok(
      k2.confirmed.some((x) => x.code === code),
      'visible after arrival',
    )
    assert.equal((await asStaff('kitchen', 'POST', `/staff/orders/${code}/start`)).body.status, 'preparing')
  })
})

describe('business day', () => {
  test("an order left open from yesterday stays off the boards, even with today's code", async () => {
    const o = await dineIn()
    const code = o.order.code
    await pay(code, o.accessToken)
    // Yesterday's order, still "confirmed", sharing today's code (codes restart every business day).
    const yesterday = new Date(Date.now() - 24 * 3600_000)
    const [stale] = await db
      .insert(orders)
      .values({
        code,
        businessDate: businessDate(yesterday),
        type: 'pickup',
        customerName: 'من امبارح',
        status: 'confirmed',
        total: 1000,
        createdAt: new Date(Date.now() - 3 * 3600_000),
        paymentDeadline: new Date(Date.now() - 3 * 3600_000),
        confirmedAt: new Date(Date.now() - 3 * 3600_000),
      })
      .returning()
    try {
      const board = CashierBoard.parse((await asStaff('cashier', 'GET', '/staff/orders/board')).body)
      const all = Object.values(board.columns).flat()
      assert.equal(all.filter((x) => x.code === code).length, 1, 'only one order with this code')
      assert.equal(all.find((x) => x.code === code)!.customerName, null)
      const kitchen = KitchenBoard.parse((await asStaff('kitchen', 'GET', '/staff/kitchen')).body)
      assert.ok(
        ![...kitchen.confirmed, ...kitchen.preparing, ...kitchen.ready].some((x) => x.customerName === 'من امبارح'),
      )

      // Acting on the code reaches today's order, never yesterday's.
      const res = await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)
      assert.equal(res.status, 200, JSON.stringify(res.body))
      const [after] = await db.select().from(orders).where(eq(orders.id, stale!.id))
      assert.equal(after!.status, 'confirmed')
      assert.equal(after!.confirmedAt!.getTime(), stale!.confirmedAt!.getTime())
    } finally {
      await db.delete(orders).where(eq(orders.id, stale!.id))
    }
  })
})

describe('ratings', () => {
  test('only after the meal, once, with the order token; the owner sees it with a summary', async () => {
    const o = await dineIn()
    const code = o.order.code
    const rate = (body: unknown, token: string | null = o.accessToken) =>
      req('POST', `/orders/${code}/rating`, { body, headers: token ? { 'x-order-token': token } : {} })

    assert.equal((await rate({ stars: 5 })).body.error, 'order_not_finished')
    await pay(code, o.accessToken)
    for (const step of ['confirm-payment', 'start', 'ready', 'handover']) {
      const role = step === 'start' || step === 'ready' ? 'kitchen' : 'cashier'
      assert.equal((await asStaff(role, 'POST', `/staff/orders/${code}/${step}`)).status, 200, step)
    }

    assert.equal((await rate({ stars: 5 }, null)).status, 401)
    assert.equal((await rate({ stars: 5 }, 'wrong-token')).status, 404)
    assert.equal((await rate({ stars: 0 })).status, 400)
    assert.equal((await rate({ stars: 6 })).status, 400)

    const empty = await req('GET', `/orders/${code}/rating`, { headers: { 'x-order-token': o.accessToken } })
    assert.deepEqual(empty.body, { rating: null })
    const ok = await rate({ stars: 2, comment: '  الشاورما كانت باردة  ' })
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal(ok.body.comment, 'الشاورما كانت باردة')
    assert.equal((await rate({ stars: 5 })).body.error, 'already_rated')
    const mine = await req('GET', `/orders/${code}/rating`, { headers: { 'x-order-token': o.accessToken } })
    assert.equal(mine.body.rating.stars, 2)

    const all = AdminRatings.parse((await asStaff('admin', 'GET', '/staff/admin/ratings')).body)
    const row = all.ratings.find((r) => r.orderCode === code && r.comment === 'الشاورما كانت باردة')
    assert.ok(row, 'the owner sees the rating')
    assert.equal(row.tableNumber, 1)
    assert.equal(row.orderType, 'dine_in')
    assert.ok(all.count >= 1 && all.byStars[2] >= 1 && all.average !== null)
    const twos = AdminRatings.parse((await asStaff('admin', 'GET', '/staff/admin/ratings?stars=2')).body)
    assert.ok(twos.ratings.every((r) => r.stars === 2))
    assert.equal(twos.count, all.count, 'the summary ignores the filter')
    assert.equal((await asStaff('admin', 'GET', '/staff/admin/ratings?stars=9')).status, 400)
    assert.equal((await asStaff('cashier', 'GET', '/staff/admin/ratings')).status, 403)
  })
})

describe('table calls', () => {
  test('customer calls, repeat is deduplicated, staff list and resolve', async () => {
    const first = await req('POST', `/tables/${table2Token}/call`, { body: { type: 'waiter' } })
    assert.equal(first.status, 201, JSON.stringify(first.body))
    const call = TableCall.parse(first.body.call)
    assert.equal(call.tableNumber, 2)
    assert.equal(first.body.alreadyOpen, false)

    const repeat = await req('POST', `/tables/${table2Token}/call`, { body: { type: 'waiter' } })
    assert.equal(repeat.status, 200)
    assert.equal(repeat.body.alreadyOpen, true)
    assert.equal(repeat.body.call.id, call.id)

    assert.equal((await req('POST', '/tables/not-a-real-token/call', { body: { type: 'bill' } })).status, 404)
    assert.equal((await req('POST', `/tables/${table2Token}/call`, { body: { type: 'coffee' } })).status, 400)

    const list = await asStaff('cashier', 'GET', '/staff/table-calls')
    assert.ok(list.body.some((c: TableCall) => c.id === call.id))
    assert.equal((await asStaff('kitchen', 'GET', '/staff/table-calls')).status, 403)

    const resolved = await asStaff('cashier', 'POST', `/staff/table-calls/${call.id}/resolve`)
    assert.equal(resolved.status, 200)
    assert.ok(resolved.body.resolvedAt)
    const after = await asStaff('cashier', 'GET', '/staff/table-calls')
    assert.ok(!after.body.some((c: TableCall) => c.id === call.id))

    // After resolving, a new call of the same type opens again.
    const next = await req('POST', `/tables/${table2Token}/call`, { body: { type: 'waiter' } })
    assert.equal(next.status, 201)
    await asStaff('cashier', 'POST', `/staff/table-calls/${next.body.call.id}/resolve`)
  })

  test('table calls are rate limited per IP and table', async () => {
    app.rateLimits.tableCall.reset()
    let last = 0
    for (let i = 0; i < 8; i++)
      last = (await req('POST', `/tables/${table2Token}/call`, { body: { type: 'bill' } })).status
    assert.equal(last, 429)
    app.rateLimits.tableCall.reset()
    const open = await asStaff('cashier', 'GET', '/staff/table-calls')
    for (const c of open.body as TableCall[]) {
      if (c.tableNumber === 2) await asStaff('cashier', 'POST', `/staff/table-calls/${c.id}/resolve`)
    }
  })
})

describe('realtime', () => {
  test('staff and customer sockets receive the right events', async () => {
    const cashier = await connect({ token: tokens.cashier })
    const kitchen = await connect({ token: tokens.kitchen })
    const customer = await connect()
    try {
      const isNew = nextEvent<StaffOrder>(cashier, 'order:new')
      const o = await dineIn()
      const code = o.order.code
      const created = StaffOrder.parse(await isNew)
      assert.equal(created.code, code)
      assert.equal(created.status, 'pending_payment')

      const joined = await customer.timeout(5000).emitWithAck('order:join', { code })
      assert.equal(joined.ok, true)

      const cashierPaid = nextEvent<StaffOrder>(cashier, 'order:updated', (p) => p.code === code)
      await pay(code, o.accessToken)
      const paid = StaffOrder.parse(await cashierPaid)
      assert.equal(paid.status, 'payment_submitted')
      assert.ok(paid.receiptUrl, 'cashier event carries the signed receipt link')

      const kitchenSeen = nextEvent<KitchenOrder>(kitchen, 'order:updated', (p) => p.code === code)
      const customerSeen = nextEvent<OrderPublic>(customer, 'order:updated', (p) => p.status === 'confirmed')
      await asStaff('cashier', 'POST', `/staff/orders/${code}/confirm-payment`)
      const k = KitchenOrder.parse(await kitchenSeen)
      assert.equal(k.status, 'confirmed')
      assert.equal(k.inKitchen, true)
      const c = OrderPublic.parse(await customerSeen)
      assert.equal(c.code, code)
      assert.ok(!('phone' in c) && !('receiptUrl' in c), 'customer payload stays public')

      const callSeen = nextEvent<TableCall>(cashier, 'table-call:new')
      app.rateLimits.tableCall.reset()
      const call = await req('POST', `/tables/${table2Token}/call`, { body: { type: 'bill' } })
      assert.equal(TableCall.parse(await callSeen).id, call.body.call.id)
      const resolvedSeen = nextEvent<TableCall>(cashier, 'table-call:resolved')
      await asStaff('cashier', 'POST', `/staff/table-calls/${call.body.call.id}/resolve`)
      assert.ok((await resolvedSeen).resolvedAt)
    } finally {
      cashier.close()
      kitchen.close()
      customer.close()
    }
  })

  test('a bad staff token is refused at the handshake', async () => {
    await assert.rejects(connect({ token: 'forged.token' }), /unauthorized/)
  })

  test('the kitchen does not get new unpaid orders', async () => {
    const kitchen = await connect({ token: tokens.kitchen })
    try {
      let got = false
      kitchen.on('order:new', () => (got = true))
      kitchen.on('order:updated', () => (got = true))
      await dineIn()
      await new Promise((r) => setTimeout(r, 300))
      assert.equal(got, false)
    } finally {
      kitchen.close()
    }
  })
})
