/**
 * End-to-end tests for the owner settings screen (`/staff/admin/*`) against the database in
 * DATABASE_URL. Needs the menu seed (npm run db:seed). Saves the settings, prices and availability
 * it touches and restores them afterwards; deletes the staff it created.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import {
  AdminMenu,
  AdminSettings,
  AdminStaff,
  AdminStaffList,
  AdminTable,
  AdminTableList,
  PaymentSettings,
} from '@baladna/shared'
import { eq, inArray, like } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { io as ioClient, type Socket } from 'socket.io-client'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { itemAddons, items, itemVariants, orders, settings, staff, tables } from '../src/db/schema'
import { hashPin } from '../src/modules/staff/pin'

const PINS = { cashier: '740101', admin: '740303' } as const
const stamp = Date.now()
const NAME_PREFIX = `test-admin-${stamp}`

let app: FastifyInstance
const tableIds: string[] = []
let base: string
const tokens = { cashier: '', admin: '' }
const ids = { cashier: '', admin: '' }
let savedSettings: (typeof settings.$inferSelect)[] = []
type ItemRow = typeof items.$inferSelect & {
  variants: (typeof itemVariants.$inferSelect)[]
  addons: (typeof itemAddons.$inferSelect)[]
}
let item: ItemRow

type Res = { status: number; body: any }
async function req(method: string, path: string, opts: { body?: unknown; token?: string } = {}): Promise<Res> {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}
const asAdmin = (method: string, path: string, body?: unknown) => req(method, path, { body, token: tokens.admin })
const login = (pin: string) => req('POST', '/staff/login', { body: { pin } })

const SETTING_KEYS = [
  'payment_methods',
  'payment_timeout_minutes',
  'opening_hours',
  'pay_later_enabled',
  'menu_price_review',
]

before(async () => {
  app = await buildApp({ config, db }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  savedSettings = await db.select().from(settings).where(inArray(settings.key, SETTING_KEYS))

  const found = await db.query.items.findFirst({
    where: eq(items.isAvailable, true),
    with: { variants: true, addons: true },
  })
  assert.ok(found && found.variants.length > 0, 'run npm run db:seed first')
  item = found

  for (const role of ['cashier', 'admin'] as const) {
    const [row] = await db
      .insert(staff)
      .values({ name: `${NAME_PREFIX}-${role}`, role, pinHash: await hashPin(PINS[role]) })
      .returning()
    ids[role] = row!.id
    const res = await login(PINS[role])
    assert.equal(res.status, 200, JSON.stringify(res.body))
    tokens[role] = res.body.token
  }
})

beforeEach(() => app.rateLimits.staffLogin.reset())

after(async () => {
  await db.delete(settings).where(inArray(settings.key, SETTING_KEYS))
  if (savedSettings.length) await db.insert(settings).values(savedSettings)
  await db.update(items).set({ isAvailable: item.isAvailable }).where(eq(items.id, item.id))
  for (const v of item.variants) await db.update(itemVariants).set({ price: v.price }).where(eq(itemVariants.id, v.id))
  for (const a of item.addons) {
    await db.update(itemAddons).set({ price: a.price, isAvailable: a.isAvailable }).where(eq(itemAddons.id, a.id))
  }
  await db.delete(staff).where(like(staff.name, `${NAME_PREFIX}%`))
  if (tableIds.length) {
    await db.delete(orders).where(inArray(orders.tableId, tableIds))
    await db.delete(tables).where(inArray(tables.id, tableIds))
  }
  await app.close()
  await sql.end()
})

describe('admin access', () => {
  test('needs a session, and the admin role', async () => {
    assert.equal((await req('GET', '/staff/admin/settings')).status, 401)
    const asCashier = await req('GET', '/staff/admin/settings', { token: tokens.cashier })
    assert.equal(asCashier.status, 403)
    assert.equal((await req('POST', '/staff/admin/staff', { token: tokens.cashier, body: {} })).status, 403)
    assert.equal((await asAdmin('GET', '/staff/admin/settings')).status, 200)
  })
})

describe('admin settings', () => {
  test('flags fake accounts, then saves real ones that the pay page shows', async () => {
    await db
      .insert(settings)
      .values({
        key: 'payment_methods',
        value: [{ method: 'bop', label: 'بنك فلسطين', accountNumber: '0000000-TODO-FAKE', accountHolder: 'TODO' }],
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: {
          value: [{ method: 'bop', label: 'بنك فلسطين', accountNumber: '0000000-TODO-FAKE', accountHolder: 'TODO' }],
        },
      })
    const before = AdminSettings.parse((await asAdmin('GET', '/staff/admin/settings')).body)
    assert.ok(before.warnings.some((w) => w.includes('وهمي')))

    const methods = [
      { method: 'bop', label: 'بنك فلسطين', accountNumber: '1234567', accountHolder: 'مطعم بلدنا' },
      { method: 'palpay', label: 'PalPay', accountNumber: '0599 123 456', accountHolder: 'مطعم بلدنا' },
    ]
    const saved = await asAdmin('POST', '/staff/admin/settings', {
      paymentMethods: methods,
      paymentTimeoutMinutes: 25,
      openingHours: { open: '11:00', close: '01:00' },
      payLaterEnabled: false,
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    const s = AdminSettings.parse(saved.body)
    assert.deepEqual(s.warnings, [])
    assert.equal(s.paymentTimeoutMinutes, 25)
    assert.deepEqual(s.openingHours, { open: '11:00', close: '01:00' })
    assert.equal(s.payLaterEnabled, false)

    const pub = PaymentSettings.parse((await req('GET', '/settings/payment')).body)
    assert.deepEqual(pub.methods, methods)
    assert.equal(pub.paymentTimeoutMinutes, 25)
    assert.equal(pub.payLaterEnabled, false)

    // Only present keys change; null clears the opening hours.
    const cleared = AdminSettings.parse((await asAdmin('POST', '/staff/admin/settings', { openingHours: null })).body)
    assert.equal(cleared.openingHours, null)
    assert.equal(cleared.paymentTimeoutMinutes, 25)
  })

  test('rejects bad values', async () => {
    const bad = [
      { paymentTimeoutMinutes: 1 },
      { paymentTimeoutMinutes: 500 },
      { openingHours: { open: '25:00', close: '01:00' } },
      { openingHours: { open: '11:00', close: '11:00' } },
      { paymentMethods: [] },
      { paymentMethods: [{ method: 'bop', label: 'x', accountNumber: '1', accountHolder: '' }] },
      {
        paymentMethods: [
          { method: 'bop', label: 'بنك', accountNumber: '123', accountHolder: 'مطعم' },
          { method: 'bop', label: 'بنك 2', accountNumber: '456', accountHolder: 'مطعم' },
        ],
      },
    ]
    for (const body of bad) {
      const res = await asAdmin('POST', '/staff/admin/settings', body)
      assert.equal(res.status, 400, JSON.stringify(body))
    }
  })
})

describe('admin staff', () => {
  test('lists staff and flags public dev PINs', async () => {
    const [dev] = await db
      .insert(staff)
      .values({ name: `${NAME_PREFIX}-public`, role: 'kitchen', pinHash: await hashPin('2222'), isActive: false })
      .returning()
    const list = AdminStaffList.parse((await asAdmin('GET', '/staff/admin/staff')).body)
    assert.equal(list.staff.find((s) => s.id === dev!.id)?.publicPin, true)
    assert.equal(list.staff.find((s) => s.id === ids.admin)?.publicPin, false)
    const firstInactive = list.staff.findIndex((s) => !s.isActive)
    assert.ok(
      list.staff.slice(firstInactive).every((s) => !s.isActive),
      'active staff come first',
    )
  })

  test('adds a member who can then log in; PINs and names must be free', async () => {
    const created = await asAdmin('POST', '/staff/admin/staff', {
      name: `${NAME_PREFIX}-new`,
      role: 'kitchen',
      pin: '740404',
    })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    const member = AdminStaff.parse(created.body)
    assert.equal(member.role, 'kitchen')
    assert.equal(member.isActive, true)
    const res = await login('740404')
    assert.equal(res.status, 200)
    assert.equal(res.body.staff.id, member.id)

    const dupPin = await asAdmin('POST', '/staff/admin/staff', {
      name: `${NAME_PREFIX}-x`,
      role: 'cashier',
      pin: PINS.cashier,
    })
    assert.equal(dupPin.status, 409)
    assert.equal(dupPin.body.error, 'pin_taken')
    const dupName = await asAdmin('POST', '/staff/admin/staff', {
      name: `${NAME_PREFIX}-new`,
      role: 'cashier',
      pin: '740505',
    })
    assert.equal(dupName.body.error, 'name_taken')
    const publicPin = await asAdmin('POST', '/staff/admin/staff', {
      name: `${NAME_PREFIX}-y`,
      role: 'cashier',
      pin: '1111',
    })
    assert.equal(publicPin.body.error, 'pin_public')
    assert.equal((await asAdmin('POST', '/staff/admin/staff', { name: 'ا', role: 'cashier', pin: '12' })).status, 400)
  })

  test('a new PIN ends open sessions and sockets at once; the old PIN stops working', async () => {
    const created = AdminStaff.parse(
      (await asAdmin('POST', '/staff/admin/staff', { name: `${NAME_PREFIX}-pin`, role: 'cashier', pin: '740606' }))
        .body,
    )
    const token = (await login('740606')).body.token as string
    assert.equal((await req('GET', '/staff/me', { token })).status, 200)
    const socket: Socket = ioClient(base, { transports: ['websocket'], reconnection: false, auth: { token } })
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve())
      socket.once('connect_error', reject)
    })
    const dropped = new Promise<void>((resolve) => socket.once('disconnect', () => resolve()))

    // Sessions issued in the same millisecond as the change are still "before" it; keep them apart.
    await new Promise((r) => setTimeout(r, 5))
    const res = await asAdmin('POST', `/staff/admin/staff/${created.id}`, { pin: '740707' })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    await dropped
    socket.close()

    assert.equal((await req('GET', '/staff/me', { token })).status, 401)
    assert.equal((await login('740606')).status, 401)
    assert.equal((await login('740707')).status, 200)
  })

  test('deactivating ends the session and blocks login; reactivating needs a new PIN', async () => {
    const created = AdminStaff.parse(
      (await asAdmin('POST', '/staff/admin/staff', { name: `${NAME_PREFIX}-off`, role: 'kitchen', pin: '740808' }))
        .body,
    )
    const token = (await login('740808')).body.token as string
    await new Promise((r) => setTimeout(r, 5))
    const off = await asAdmin('POST', `/staff/admin/staff/${created.id}`, { isActive: false })
    assert.equal(off.body.isActive, false)
    assert.equal((await req('GET', '/staff/me', { token })).status, 401)
    assert.equal((await login('740808')).status, 401)

    const noPin = await asAdmin('POST', `/staff/admin/staff/${created.id}`, { isActive: true })
    assert.equal(noPin.body.error, 'pin_required')
    const back = await asAdmin('POST', `/staff/admin/staff/${created.id}`, { isActive: true, pin: '740909' })
    assert.equal(back.status, 200)
    assert.equal((await login('740909')).status, 200)
  })

  test('renames a member; names stay unique', async () => {
    const m = AdminStaff.parse(
      (await asAdmin('POST', '/staff/admin/staff', { name: `${NAME_PREFIX}-old`, role: 'kitchen', pin: '741010' }))
        .body,
    )
    const renamed = await asAdmin('POST', `/staff/admin/staff/${m.id}`, { name: `${NAME_PREFIX}-new-name` })
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body))
    assert.equal(renamed.body.name, `${NAME_PREFIX}-new-name`)
    const clash = await asAdmin('POST', `/staff/admin/staff/${m.id}`, { name: `${NAME_PREFIX}-cashier` })
    assert.equal(clash.body.error, 'name_taken')
    assert.equal((await login('741010')).status, 200, 'a rename keeps the PIN and does not end sessions')
  })

  test('an admin cannot lock themselves out', async () => {
    const self = await asAdmin('POST', `/staff/admin/staff/${ids.admin}`, { isActive: false })
    assert.equal(self.body.error, 'self_deactivate')
    const demote = await asAdmin('POST', `/staff/admin/staff/${ids.admin}`, { role: 'cashier' })
    assert.equal(demote.body.error, 'self_demote')
    assert.equal((await asAdmin('POST', '/staff/admin/staff/not-a-uuid', { isActive: false })).status, 404)
    assert.equal((await asAdmin('POST', `/staff/admin/staff/${ids.cashier}`, {})).status, 400)
  })
})

describe('admin menu', () => {
  test('lists sold-out items too, and marking one sold out hides it from /menu', async () => {
    const off = await asAdmin('POST', `/staff/admin/menu/items/${item.id}`, { isAvailable: false })
    assert.equal(off.status, 200, JSON.stringify(off.body))
    assert.equal(off.body.isAvailable, false)

    const menu = AdminMenu.parse((await asAdmin('GET', '/staff/admin/menu')).body)
    assert.ok(menu.categories.some((c) => c.items.some((i) => i.id === item.id && !i.isAvailable)))
    const pub = (await req('GET', '/menu')).body
    assert.ok(!pub.categories.some((c: any) => c.items.some((i: any) => i.id === item.id)))

    await asAdmin('POST', `/staff/admin/menu/items/${item.id}`, { isAvailable: true })
    const back = (await req('GET', '/menu')).body
    assert.ok(back.categories.some((c: any) => c.items.some((i: any) => i.id === item.id)))
  })

  test('changes prices and clears the price-review note', async () => {
    const v = item.variants[0]!
    await db
      .insert(settings)
      .values({ key: 'menu_price_review', value: [{ item: item.nameAr, printed: '10', oldSite: '12' }] })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: [{ item: item.nameAr, printed: '10', oldSite: '12' }] },
      })
    const listed = AdminMenu.parse((await asAdmin('GET', '/staff/admin/menu')).body)
    const flagged = listed.categories.flatMap((c) => c.items).find((i) => i.id === item.id)
    assert.deepEqual(flagged?.priceReview, { printed: '10', oldSite: '12' })

    const res = await asAdmin('POST', `/staff/admin/menu/items/${item.id}`, { variants: [{ id: v.id, price: 12.5 }] })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.variants.find((x: any) => x.id === v.id).price, 12.5)
    assert.equal(res.body.priceReview, null)
    const pub = (await req('GET', '/menu')).body
    const pubItem = pub.categories.flatMap((c: any) => c.items).find((i: any) => i.id === item.id)
    assert.equal(pubItem.variants.find((x: any) => x.id === v.id).price, 12.5)
  })

  test('rejects variants of another item and bad prices', async () => {
    const other = await db.query.items.findFirst({
      where: (t, { ne }) => ne(t.id, item.id),
      with: { variants: true },
    })
    assert.ok(other && other.variants[0])
    const wrong = await asAdmin('POST', `/staff/admin/menu/items/${item.id}`, {
      variants: [{ id: other.variants[0].id, price: 5 }],
    })
    assert.equal(wrong.body.error, 'variant_not_in_item')
    const neg = await asAdmin('POST', `/staff/admin/menu/items/${item.id}`, {
      variants: [{ id: item.variants[0]!.id, price: -1 }],
    })
    assert.equal(neg.status, 400)
    assert.equal((await asAdmin('POST', '/staff/admin/menu/items/nope', { isAvailable: true })).status, 404)
  })
})

/** 201 when the table token opens a dine-in order, 422 when it is unknown or the table is off. */
async function orderAt(tableToken: string): Promise<number> {
  app.rateLimits.create.reset()
  const res = await req('POST', '/orders', {
    body: {
      type: 'dine_in',
      tableToken,
      paymentMethod: 'bop',
      items: [{ itemId: item.id, variantId: item.variants[0]!.id, qty: 1 }],
    },
  })
  return res.status
}

describe('admin tables', () => {
  test('adds the next table; its QR token opens the menu; duplicates are refused', async () => {
    const before = AdminTableList.parse((await asAdmin('GET', '/staff/admin/tables')).body)
    const maxNo = Math.max(0, ...before.tables.map((t) => t.number))
    const res = await asAdmin('POST', '/staff/admin/tables', {})
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const t = AdminTable.parse(res.body)
    tableIds.push(t.id)
    assert.equal(t.number, maxNo + 1)
    assert.match(t.qrToken, /^[A-Za-z0-9_-]{16}$/)
    assert.equal(await orderAt(t.qrToken), 201)
    const dup = await asAdmin('POST', '/staff/admin/tables', { number: t.number })
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error, 'table_exists')
    assert.equal((await req('GET', '/staff/admin/tables', { token: tokens.cashier })).status, 403)
  })

  test('a new QR token retires the old one; an inactive table does not open', async () => {
    const t = AdminTable.parse((await asAdmin('POST', '/staff/admin/tables', {})).body)
    tableIds.push(t.id)
    const fresh = AdminTable.parse((await asAdmin('POST', `/staff/admin/tables/${t.id}`, { newQr: true })).body)
    assert.notEqual(fresh.qrToken, t.qrToken)
    assert.equal(await orderAt(t.qrToken), 422)
    assert.equal(await orderAt(fresh.qrToken), 201)

    const off = AdminTable.parse((await asAdmin('POST', `/staff/admin/tables/${t.id}`, { isActive: false })).body)
    assert.equal(off.isActive, false)
    assert.equal(await orderAt(fresh.qrToken), 422)
    assert.equal((await asAdmin('POST', '/staff/admin/tables/nope', { isActive: true })).status, 404)
    assert.equal((await asAdmin('POST', `/staff/admin/tables/${t.id}`, {})).status, 400)
  })
})
