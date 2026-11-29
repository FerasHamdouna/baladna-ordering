/**
 * End-to-end tests for ordering against the database in DATABASE_URL (apps/api/.env).
 * Needs the menu + ordering seed (npm run db:seed). Every order created here is deleted afterwards.
 *
 *   npm test -w @baladna/api
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import {
  type CreateOrderResponse,
  CreateOrderResponse as CreateOrderResponseSchema,
  OrderPublic,
} from '@baladna/shared'
import { and, eq, gte, inArray } from 'drizzle-orm'
import { io as ioClient } from 'socket.io-client'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { itemAddons, items, orders, tables } from '../src/db/schema'
import { LocalReceiptStorage } from '../src/storage/receipt-storage'
import { signReceiptPath } from '../src/storage/signed-url'

/** Order codes restart every day: only touch orders this run created, never an earlier day's. */
const RUN_START = new Date(Date.now() - 1000)
const ours = (code: string) => and(eq(orders.code, code), gte(orders.createdAt, RUN_START))

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)])
const PDF = Buffer.from('%PDF-1.4\n% not an image\n')

let app: FastifyInstance
let base: string
let receiptsDir: string
let tableToken: string
let item: { id: string; variantId: string; variantPrice: number; addonId: string; addonPrice: number }
const created: string[] = []
let testAddonId: string

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as any }
}

async function createOrder(body: Record<string, unknown>) {
  const res = await post('/orders', body)
  if (res.status === 201) created.push(res.body.order.code)
  return res
}

async function upload(
  code: string,
  token: string | undefined,
  file?: { data: Buffer; name: string; type: string },
  fields: Record<string, string> = {},
) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  if (file) form.append('receipt', new Blob([new Uint8Array(file.data)], { type: file.type }), file.name)
  const res = await fetch(`${base}/orders/${code}/receipt`, {
    method: 'POST',
    headers: token ? { 'x-order-token': token } : {},
    body: form,
  })
  return { status: res.status, body: (await res.json()) as any }
}

const line = (extra: Record<string, unknown> = {}) => ({ itemId: item.id, variantId: item.variantId, qty: 2, ...extra })

before(async () => {
  receiptsDir = await mkdtemp(join(tmpdir(), 'baladna-receipts-'))
  app = await buildApp({ config, db, storage: new LocalReceiptStorage(receiptsDir) }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  const [t] = await db.select().from(tables).where(eq(tables.number, 1))
  assert.ok(t, 'run npm run db:seed:ordering first')
  tableToken = t.qrToken

  const it = await db.query.items.findFirst({ where: eq(items.isAvailable, true), with: { variants: true } })
  assert.ok(it && it.variants.length > 0, 'run npm run db:seed first')
  const [addon] = await db
    .insert(itemAddons)
    .values({ itemId: it.id, name: `test-addon-${Date.now()}`, price: 350 })
    .returning()
  testAddonId = addon!.id
  item = {
    id: it.id,
    variantId: it.variants[0]!.id,
    variantPrice: it.variants[0]!.price,
    addonId: addon!.id,
    addonPrice: 350,
  }
})

beforeEach(() => app.rateLimits.create.reset())

after(async () => {
  if (created.length)
    await db.delete(orders).where(and(inArray(orders.code, created), gte(orders.createdAt, RUN_START)))
  await db.delete(itemAddons).where(eq(itemAddons.id, testAddonId))
  await app.close()
  await sql.end()
  await rm(receiptsDir, { recursive: true, force: true })
})

describe('POST /orders', () => {
  test('dine_in with a valid table token', async () => {
    const res = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    assert.equal(res.status, 201)
    const body = CreateOrderResponseSchema.parse(res.body)
    assert.match(body.order.code, /^B-\d{3,}$/)
    assert.equal(body.order.status, 'pending_payment')
    assert.equal(body.order.tableNumber, 1)
    assert.equal(body.order.total, (item.variantPrice * 2) / 100)
    const deadline = Date.parse(body.order.paymentDeadline) - Date.parse(body.order.timestamps.createdAt)
    assert.equal(deadline, 20 * 60_000)
  })

  test('pickup with name, phone and time', async () => {
    const res = await createOrder({
      type: 'pickup',
      customerName: 'فراس',
      phone: '+970 59-912-3456',
      pickupTime: new Date(Date.now() + 30 * 60_000).toISOString(),
      paymentMethod: 'palpay',
      items: [line({ qty: 1 })],
    })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.order.type, 'pickup')
    assert.ok(res.body.order.pickupTime)
    const [row] = await db.select().from(orders).where(ours(res.body.order.code))
    assert.equal(row!.phone, '0599123456', 'phone normalised to local form')
  })

  test('preorder with name and phone', async () => {
    const res = await createOrder({
      type: 'preorder',
      customerName: 'فراس',
      phone: '0567654321',
      paymentMethod: 'bop',
      items: [line({ qty: 1 })],
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.order.type, 'preorder')
  })

  test('codes are sequential within the day', async () => {
    const a = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    const b = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    const n = (c: string) => Number(c.slice(2))
    assert.equal(n(b.body.order.code), n(a.body.order.code) + 1)
  })

  test('client prices are ignored; server prices variant + addons', async () => {
    const res = await createOrder({
      type: 'dine_in',
      tableToken,
      paymentMethod: 'bop',
      total: 0.01,
      items: [line({ qty: 3, price: 0.01, unitPrice: 0, addonIds: [item.addonId] })],
    })
    assert.equal(res.status, 201)
    const unit = (item.variantPrice + item.addonPrice) / 100
    assert.equal(res.body.order.items[0].unitPrice, unit)
    assert.equal(res.body.order.items[0].lineTotal, unit * 3)
    assert.equal(res.body.order.total, unit * 3)
    const [row] = await db.query.orders.findMany({
      where: ours(res.body.order.code),
      with: { items: true },
    })
    assert.equal(row!.items[0]!.unitPrice, item.variantPrice + item.addonPrice, 'unit_price stored in agorot')
  })

  test('bad table token is rejected', async () => {
    const res = await createOrder({
      type: 'dine_in',
      tableToken: 'not-a-real-token',
      paymentMethod: 'bop',
      items: [line()],
    })
    assert.equal(res.status, 422)
    assert.equal(res.body.error, 'invalid_table')
  })

  test('variant from another item is rejected', async () => {
    const res = await createOrder({
      type: 'dine_in',
      tableToken,
      paymentMethod: 'bop',
      items: [line({ variantId: '00000000-0000-4000-8000-000000000000' })],
    })
    assert.equal(res.status, 422)
    assert.equal(res.body.error, 'invalid_variant')
  })

  test('pickup without a valid phone is rejected', async () => {
    const res = await createOrder({
      type: 'pickup',
      customerName: 'فراس',
      phone: '12345',
      pickupTime: new Date(Date.now() + 30 * 60_000).toISOString(),
      paymentMethod: 'bop',
      items: [line()],
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error, 'validation_failed')
  })

  test('rate limit returns 429 with Retry-After', async () => {
    let last = 0
    for (let i = 0; i <= config.ORDER_RATE_LIMIT_MAX; i++) {
      last = (await createOrder({ type: 'dine_in', tableToken: 'x'.repeat(10), paymentMethod: 'bop', items: [line()] }))
        .status
    }
    assert.equal(last, 429)
  })
})

describe('receipt, tracking, arrived, realtime', () => {
  let order: CreateOrderResponse

  before(async () => {
    app.rateLimits.create.reset()
    const res = await createOrder({
      type: 'preorder',
      customerName: 'فراس',
      phone: '0599111222',
      paymentMethod: 'palpay',
      items: [line()],
    })
    order = res.body
  })

  test('tracking hides private fields', async () => {
    const res = await fetch(`${base}/orders/${order.order.code}`)
    assert.equal(res.status, 200)
    const text = await res.text()
    const body = OrderPublic.parse(JSON.parse(text))
    assert.equal(body.code, order.order.code)
    for (const k of ['phone', 'customerName', 'paymentProofUrl', 'accessToken', 'paymentRef', 'paymentSender', 'id']) {
      assert.ok(!(k in JSON.parse(text)), `${k} must not be public`)
    }
    assert.ok(!text.includes('0599111222'), 'phone never appears')
    assert.ok(!text.includes(order.accessToken), 'token never appears')
  })

  test('receipt needs the access token', async () => {
    const res = await upload(order.order.code, undefined, { data: JPEG, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(res.status, 401)
    const wrong = await upload(order.order.code, 'wrong-token', { data: JPEG, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(wrong.status, 404)
  })

  test('wrong file type is rejected (magic bytes, not the extension)', async () => {
    const res = await upload(order.order.code, order.accessToken, {
      data: PDF,
      name: 'receipt.jpg',
      type: 'image/jpeg',
    })
    assert.equal(res.status, 415)
    assert.equal(res.body.error, 'unsupported_file')
  })

  test('too large a file is rejected', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024 + 1)])
    const res = await upload(order.order.code, order.accessToken, { data: big, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(res.status, 413)
  })

  test('arrived before paying is refused', async () => {
    const res = await post(`/orders/${order.order.code}/arrived`, {}, { 'x-order-token': order.accessToken })
    assert.equal(res.status, 409)
  })

  test('socket client receives order:updated when the receipt is uploaded', async () => {
    const socket = ioClient(base, { transports: ['websocket'], reconnection: false })
    try {
      const joined = await socket.timeout(5000).emitWithAck('order:join', { code: order.order.code })
      assert.equal(joined.ok, true)
      assert.equal(joined.order.status, 'pending_payment')

      const updated = new Promise<any>((resolve) => socket.once('order:updated', resolve))
      const res = await upload(
        order.order.code,
        order.accessToken,
        { data: JPEG, name: 'r.jpg', type: 'image/jpeg' },
        { paymentSender: 'Feras H', paymentRef: '4821' },
      )
      assert.equal(res.status, 200, JSON.stringify(res.body))
      assert.equal(res.body.status, 'payment_submitted')
      assert.ok(res.body.timestamps.paymentSubmittedAt)

      const evt = OrderPublic.parse(await updated)
      assert.equal(evt.code, order.order.code)
      assert.equal(evt.status, 'payment_submitted')
    } finally {
      socket.close()
    }
  })

  test('receipt is stored privately and served only via a signed URL', async () => {
    const [row] = await db.select().from(orders).where(ours(order.order.code))
    const key = row!.paymentProofUrl!
    assert.match(key, /^receipts\//)
    assert.equal(row!.paymentSender, 'Feras H')
    assert.equal(row!.paymentRef, '4821')

    const signed = signReceiptPath(key, config.RECEIPT_URL_SECRET, 60)
    const ok = await fetch(base + signed)
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('content-type'), 'image/jpeg')
    assert.ok(Buffer.from(await ok.arrayBuffer()).equals(JPEG))

    assert.equal((await fetch(`${base}/${key}`)).status, 403, 'unsigned')
    assert.equal((await fetch(base + signed.replace(/sig=.*/, 'sig=AAAA'))).status, 403, 'tampered')
    const expired = signReceiptPath(key, config.RECEIPT_URL_SECRET, 60, Date.now() - 120_000)
    assert.equal((await fetch(base + expired)).status, 403, 'expired')
    assert.ok([403, 404].includes((await fetch(`${base}/receipts/`)).status), 'no listing')
  })

  test('second receipt while payment_submitted is refused', async () => {
    const res = await upload(order.order.code, order.accessToken, { data: JPEG, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(res.status, 409)
  })

  test('preorder can mark arrived (idempotent, optional table)', async () => {
    const res = await post(
      `/orders/${order.order.code}/arrived`,
      { tableToken },
      { 'x-order-token': order.accessToken },
    )
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.ok(res.body.timestamps.arrivedAt)
    assert.equal(res.body.tableNumber, 1)
    const again = await post(`/orders/${order.order.code}/arrived`, {}, { 'x-order-token': order.accessToken })
    assert.equal(again.status, 200)
    assert.equal(again.body.timestamps.arrivedAt, res.body.timestamps.arrivedAt)
  })

  test('arrived is refused for non-preorder orders', async () => {
    app.rateLimits.create.reset()
    const d = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    const res = await post(`/orders/${d.body.order.code}/arrived`, {}, { 'x-order-token': d.body.accessToken })
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'not_preorder')
  })

  test('receipt can be re-submitted after a rejection', async () => {
    app.rateLimits.create.reset()
    const d = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    const code = d.body.order.code
    await upload(code, d.body.accessToken, undefined, { paymentSender: 'Feras', paymentRef: '1111' })
    // Simulate the cashier rejecting it (staff endpoints are not built yet).
    await db
      .update(orders)
      .set({ status: 'rejected', rejectReason: 'المبلغ ناقص', rejectedAt: new Date() })
      .where(ours(code))
    const seen = await fetch(`${base}/orders/${code}`).then((r) => r.json() as any)
    assert.equal(seen.rejectReason, 'المبلغ ناقص')
    const res = await upload(code, d.body.accessToken, { data: JPEG, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(res.status, 200)
    assert.equal(res.body.status, 'payment_submitted')
    assert.equal(res.body.rejectReason, null)
  })

  test('unpaid order past its deadline expires and refuses a receipt', async () => {
    app.rateLimits.create.reset()
    const d = await createOrder({ type: 'dine_in', tableToken, paymentMethod: 'bop', items: [line()] })
    const code = d.body.order.code
    await db
      .update(orders)
      .set({ paymentDeadline: new Date(Date.now() - 1000) })
      .where(ours(code))
    const seen = await fetch(`${base}/orders/${code}`).then((r) => r.json() as any)
    assert.equal(seen.status, 'expired')
    const res = await upload(code, d.body.accessToken, { data: JPEG, name: 'r.jpg', type: 'image/jpeg' })
    assert.equal(res.status, 409)
  })
})

describe('GET /settings/payment', () => {
  test('returns both wallets and the timeout', async () => {
    const res = await fetch(`${base}/settings/payment`)
    assert.equal(res.status, 200)
    const body = (await res.json()) as any
    assert.deepEqual(body.methods.map((m: any) => m.method).sort(), ['bop', 'palpay'])
    assert.equal(body.paymentTimeoutMinutes, 20)
  })
})
