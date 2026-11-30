/**
 * Fake-order protection and the table code, end to end against DATABASE_URL (needs the menu seed):
 * - POST /tables/find (table number + printed code → QR token), throttled;
 * - at most 3 unpaid orders per phone and per device;
 * - the cashier's «طلب وهمي» calls off the sender's unpaid orders and blocks phone + device.
 * Cleans up the orders, blocks, table and staff it created.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { and, eq, gte, inArray, max } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { blockedClients, items, orders, staff, tables } from '../src/db/schema'
import { MAX_OPEN_ORDERS } from '../src/modules/orders/abuse'
import { hashPin } from '../src/modules/staff/pin'
import { tableCode } from '../src/modules/tables/table-code'

const RUN_START = new Date(Date.now() - 1000)
const PIN = '730909'
const NAME = `test-abuse-${Date.now()}`
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)])
/** Numbers and device ids unique to this run, so earlier runs' blocks never interfere. */
const rand = () => String(Math.floor(1e6 + Math.random() * 8e6))
const phone = () => `059${rand()}`
const device = () => `dev${rand()}${rand()}`

let app: FastifyInstance
let base: string
let token = ''
let tableId = ''
let tableNumber = 0
let qrToken = ''
let item: { id: string; variantId: string }
const codes: string[] = []
const phones: string[] = []
const devices: string[] = []

type Res = { status: number; body: any }
async function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null } as Res
}

async function order(body: Record<string, unknown>, deviceId?: string): Promise<Res> {
  app.rateLimits.create.reset()
  const res = await req(
    'POST',
    '/orders',
    { paymentMethod: 'bop', items: [{ itemId: item.id, variantId: item.variantId, qty: 1 }], ...body },
    deviceId ? { 'x-device-id': deviceId } : {},
  )
  if (res.status === 201) codes.push(res.body.order.code)
  return res
}
const preorder = (p: string, deviceId?: string) => {
  phones.push(p)
  if (deviceId) devices.push(deviceId)
  return order({ type: 'preorder', customerName: 'تجربة', phone: p }, deviceId)
}

async function upload(code: string, accessToken: string) {
  const form = new FormData()
  form.append('paymentSender', 'Test Sender')
  form.append('receipt', new Blob([new Uint8Array(JPEG)], { type: 'image/jpeg' }), 'r.jpg')
  const res = await fetch(`${base}/orders/${code}/receipt`, {
    method: 'POST',
    headers: { 'x-order-token': accessToken },
    body: form,
  })
  return { status: res.status, body: (await res.json()) as any }
}

const statusOf = async (code: string) => {
  const [row] = await db
    .select({ status: orders.status, spamAt: orders.spamAt })
    .from(orders)
    .where(and(eq(orders.code, code), gte(orders.createdAt, RUN_START)))
  return row
}

before(async () => {
  app = await buildApp({ config, db }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  const found = await db.query.items.findFirst({ where: eq(items.isAvailable, true), with: { variants: true } })
  assert.ok(found?.variants[0], 'run npm run db:seed first')
  item = { id: found.id, variantId: found.variants[0].id }

  await db.insert(staff).values({ name: NAME, role: 'cashier', pinHash: await hashPin(PIN) })
  const login = await req('POST', '/staff/login', { pin: PIN })
  assert.equal(login.status, 200, JSON.stringify(login.body))
  token = login.body.token

  const [row] = await db.select({ n: max(tables.number) }).from(tables)
  tableNumber = (row?.n ?? 0) + 500
  qrToken = `abuse${rand()}${rand()}`
  const [t] = await db.insert(tables).values({ number: tableNumber, qrToken }).returning()
  tableId = t!.id
})

beforeEach(() => {
  app.rateLimits.tableFind.reset()
  app.rateLimits.staffLogin.reset()
})

after(async () => {
  if (codes.length) await db.delete(orders).where(and(inArray(orders.code, codes), gte(orders.createdAt, RUN_START)))
  const values = [...phones, ...devices]
  if (values.length) await db.delete(blockedClients).where(inArray(blockedClients.value, values))
  if (tableId) await db.delete(tables).where(eq(tables.id, tableId))
  await db.delete(staff).where(eq(staff.name, NAME))
  await app.close()
  await sql.end()
})

describe('table code', () => {
  test('number + printed code gives the QR token; any case; wrong code or number is refused', async () => {
    const code = tableCode(qrToken)
    assert.match(code, /^[A-HJ-NP-Z2-9]{4}$/)
    const ok = await req('POST', '/tables/find', { number: tableNumber, code: ` ${code.toLowerCase()} ` })
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.deepEqual(ok.body, { token: qrToken, number: tableNumber })

    const wrongCode = code === 'AAAA' ? 'BBBB' : 'AAAA'
    assert.equal(
      (await req('POST', '/tables/find', { number: tableNumber, code: wrongCode })).body.error,
      'table_code_wrong',
    )
    assert.equal((await req('POST', '/tables/find', { number: tableNumber + 1, code })).status, 404)
    assert.equal((await req('POST', '/tables/find', { number: 0, code })).status, 400)
  })

  test('guessing is throttled per table number', async () => {
    let last = 0
    for (let i = 0; i < 9; i++) last = (await req('POST', '/tables/find', { number: tableNumber, code: 'ZZZZ' })).status
    assert.equal(last, 429)
  })

  test('an inactive table is not found', async () => {
    await db.update(tables).set({ isActive: false }).where(eq(tables.id, tableId))
    const res = await req('POST', '/tables/find', { number: tableNumber, code: tableCode(qrToken) })
    assert.equal(res.status, 404)
    await db.update(tables).set({ isActive: true }).where(eq(tables.id, tableId))
  })
})

describe('open orders cap', () => {
  test(`a phone holds at most ${MAX_OPEN_ORDERS} unpaid orders`, async () => {
    const p = phone()
    for (let i = 0; i < MAX_OPEN_ORDERS; i++) assert.equal((await preorder(p)).status, 201)
    const fourth = await preorder(p)
    assert.equal(fourth.status, 429)
    assert.equal(fourth.body.error, 'too_many_open_orders')
    assert.equal((await preorder(phone())).status, 201, 'another number is fine')
  })

  test(`a device holds at most ${MAX_OPEN_ORDERS} unpaid orders, even with other numbers`, async () => {
    const d = device()
    for (let i = 0; i < MAX_OPEN_ORDERS; i++) assert.equal((await preorder(phone(), d)).status, 201)
    assert.equal((await preorder(phone(), d)).status, 429)
    const dineIn = await order({ type: 'dine_in', tableToken: qrToken }, d)
    assert.equal(dineIn.status, 429, 'dine-in counts by device')
  })

  test('a paid (confirmed) order no longer counts', async () => {
    const p = phone()
    const first = await preorder(p)
    for (let i = 1; i < MAX_OPEN_ORDERS; i++) await preorder(p)
    assert.equal((await upload(first.body.order.code, first.body.accessToken)).status, 200)
    const ok = await req(
      'POST',
      `/staff/orders/${first.body.order.code}/confirm-payment`,
      {},
      {
        authorization: `Bearer ${token}`,
      },
    )
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.equal((await preorder(p)).status, 201)
  })
})

describe('«طلب وهمي»', () => {
  test('calls off the sender’s unpaid orders and blocks phone and device for a day', async () => {
    const p = phone()
    const d = device()
    const a = await preorder(p, d)
    const b = await preorder(p) // same phone, no device
    const c = await preorder(phone(), d) // same device, other number
    assert.equal((await upload(c.body.order.code, c.body.accessToken)).status, 200)
    const stranger = await preorder(phone(), device())

    const res = await req('POST', `/staff/orders/${a.body.order.code}/spam`, {}, { authorization: `Bearer ${token}` })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.ok(!res.body.actions.includes('mark_spam'))

    assert.equal((await statusOf(a.body.order.code))?.status, 'expired')
    assert.equal((await statusOf(b.body.order.code))?.status, 'expired')
    const cRow = await statusOf(c.body.order.code)
    assert.equal(cRow?.status, 'rejected')
    assert.ok(cRow?.spamAt)
    assert.equal((await statusOf(stranger.body.order.code))?.status, 'pending_payment', 'others untouched')

    const byPhone = await preorder(p)
    assert.equal(byPhone.status, 403)
    assert.equal(byPhone.body.error, 'client_blocked')
    assert.equal((await preorder(phone(), d)).status, 403)

    const again = await upload(c.body.order.code, c.body.accessToken)
    assert.equal(again.status, 409)
    assert.equal(again.body.error, 'order_spam')

    const twice = await req('POST', `/staff/orders/${a.body.order.code}/spam`, {}, { authorization: `Bearer ${token}` })
    assert.equal(twice.status, 409)
  })

  test('only staff can mark spam', async () => {
    const a = await preorder(phone())
    assert.equal((await req('POST', `/staff/orders/${a.body.order.code}/spam`, {})).status, 401)
  })
})
