/**
 * End-to-end tests for the owner's menu editor (`/staff/admin/menu/*`) against the database in
 * DATABASE_URL. Works in its own test categories and deletes them afterwards (with the orders it
 * placed); photos go to a temp folder.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import { AdminCategory, AdminMenu, AdminMenuItem, type MenuItemInput } from '@baladna/shared'
import { eq, inArray, like } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { categories, items, itemVariants, orders, staff, tables } from '../src/db/schema'
import { hashPin } from '../src/modules/staff/pin'
import { LocalMediaStorage } from '../src/storage/media-storage'

const PIN = '740505'
const stamp = Date.now()
const PREFIX = `test-menu-${stamp}`

let app: FastifyInstance
let base: string
let token = ''
let mediaDir = ''
let tableId = ''
let tableToken = ''
const categoryIds: string[] = []
const orderCodes: string[] = []

type Res = { status: number; body: any; headers: Headers }
async function req(method: string, path: string, opts: { body?: unknown; form?: FormData; auth?: boolean } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(opts.auth === false ? {} : { authorization: `Bearer ${token}` }),
    },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  })
  const text = await res.text()
  let body: any = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { status: res.status, body, headers: res.headers } satisfies Res
}
const post = (path: string, body: unknown = {}) => req('POST', path, { body })

async function newCategory(name: string): Promise<AdminCategory> {
  const res = await post('/staff/admin/menu/categories', { nameAr: `${PREFIX} ${name}` })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  categoryIds.push(res.body.id)
  return AdminCategory.parse(res.body)
}

const baseItem = (over: Partial<MenuItemInput> = {}): MenuItemInput => ({
  nameAr: 'صنف تجربة',
  description: 'وصف قصير',
  imageUrl: null,
  isFeatured: false,
  variants: [{ label: 'عادي', price: 10 }],
  addons: [],
  ...over,
})

async function newItem(categoryId: string, over: Partial<MenuItemInput> = {}): Promise<AdminMenuItem> {
  const res = await post('/staff/admin/menu/items', { categoryId, ...baseItem(over) })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return AdminMenuItem.parse(res.body)
}

const publicItems = async () =>
  ((await req('GET', '/menu', { auth: false })).body.categories as any[]).flatMap((c) => c.items as any[])
const adminMenu = async () => AdminMenu.parse((await req('GET', '/staff/admin/menu')).body)

async function placeOrder(itemId: string, variantId: string) {
  app.rateLimits.create.reset()
  const res = await req('POST', '/orders', {
    auth: false,
    body: { type: 'dine_in', tableToken, paymentMethod: 'bop', items: [{ itemId, variantId, qty: 1 }] },
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  orderCodes.push(res.body.order.code)
  return res.body as { order: { code: string }; accessToken: string }
}

/** Smallest valid-looking WebP header (magic bytes are all the API checks). */
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(20)])
function photoForm(data: Buffer, type = 'image/webp', field = 'image') {
  const form = new FormData()
  form.append(field, new Blob([new Uint8Array(data)], { type }), 'photo.webp')
  return form
}

before(async () => {
  mediaDir = await mkdtemp(join(tmpdir(), 'baladna-media-'))
  app = await buildApp({ config, db, media: new LocalMediaStorage(mediaDir) }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  await db.insert(staff).values({ name: `${PREFIX}-admin`, role: 'admin', pinHash: await hashPin(PIN) })
  const login = await req('POST', '/staff/login', { body: { pin: PIN }, auth: false })
  assert.equal(login.status, 200, JSON.stringify(login.body))
  token = login.body.token

  const t = await post('/staff/admin/tables', {})
  assert.equal(t.status, 201, JSON.stringify(t.body))
  tableId = t.body.id
  tableToken = t.body.qrToken
})

beforeEach(() => app.rateLimits.staffLogin.reset())

after(async () => {
  if (orderCodes.length) await db.delete(orders).where(inArray(orders.code, orderCodes))
  if (tableId) await db.delete(tables).where(eq(tables.id, tableId))
  if (categoryIds.length) {
    await db.delete(items).where(inArray(items.categoryId, categoryIds))
    await db.delete(categories).where(inArray(categories.id, categoryIds))
  }
  await db.delete(staff).where(like(staff.name, `${PREFIX}%`))
  await rm(mediaDir, { recursive: true, force: true })
  await app.close()
  await sql.end()
})

describe('menu categories', () => {
  test('adds a category last, renames it, refuses a duplicate name and moves it up', async () => {
    const a = await newCategory('أ')
    const b = await newCategory('ب')
    let menu = await adminMenu()
    assert.deepEqual(
      menu.categories.slice(-2).map((c) => c.id),
      [a.id, b.id],
    )

    const renamed = await post(`/staff/admin/menu/categories/${a.id}`, { nameAr: `${PREFIX} أول` })
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body))
    assert.equal(renamed.body.nameAr, `${PREFIX} أول`)
    const dup = await post(`/staff/admin/menu/categories/${b.id}`, { nameAr: `${PREFIX} أول` })
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error, 'category_name_taken')

    const moved = await post(`/staff/admin/menu/categories/${b.id}/move`, { direction: 'up' })
    assert.equal(moved.status, 200, JSON.stringify(moved.body))
    menu = AdminMenu.parse(moved.body)
    assert.deepEqual(
      menu.categories.slice(-2).map((c) => c.id),
      [b.id, a.id],
    )
    assert.equal((await post('/staff/admin/menu/categories/nope/move', { direction: 'up' })).status, 404)
  })

  test('a hidden category leaves the customer menu; an empty one is deleted outright', async () => {
    const c = await newCategory('مخفي')
    const i = await newItem(c.id)
    assert.ok((await publicItems()).some((x) => x.id === i.id))

    await post(`/staff/admin/menu/categories/${c.id}`, { isActive: false })
    assert.ok(!(await publicItems()).some((x) => x.id === i.id))
    assert.ok((await adminMenu()).categories.some((x) => x.id === c.id && !x.isActive))

    const empty = await newCategory('فاضي')
    const del = await post(`/staff/admin/menu/categories/${empty.id}/delete`)
    assert.deepEqual(del.body, { deleted: true, archived: false })
    assert.equal((await db.select().from(categories).where(eq(categories.id, empty.id))).length, 0)
  })
})

describe('menu items', () => {
  test('creates an item with sizes and add-ons; it shows on /menu at once', async () => {
    const c = await newCategory('أصناف')
    const created = await newItem(c.id, {
      nameAr: 'شاورما تجربة',
      isFeatured: true,
      variants: [
        { label: 'صغير', price: 10 },
        { label: 'كبير', price: 18.5 },
      ],
      addons: [{ name: 'جبنة', price: 2 }],
    })
    assert.deepEqual(
      created.variants.map((v) => [v.label, v.price]),
      [
        ['صغير', 10],
        ['كبير', 18.5],
      ],
    )
    const pub = (await publicItems()).find((x) => x.id === created.id)
    assert.ok(pub, 'new item is on /menu')
    assert.equal(pub.isFeatured, true)
    assert.equal(pub.addons[0].name, 'جبنة')

    const dup = await post('/staff/admin/menu/items', { categoryId: c.id, ...baseItem({ nameAr: 'شاورما تجربة' }) })
    assert.equal(dup.status, 409)
    const twin = await post('/staff/admin/menu/items', {
      categoryId: c.id,
      ...baseItem({
        nameAr: 'آخر',
        variants: [
          { label: 'صغير', price: 1 },
          { label: 'صغير', price: 2 },
        ],
      }),
    })
    assert.equal(twin.status, 400)
    const noCat = await post('/staff/admin/menu/items', baseItem({ nameAr: 'بلا قسم' }))
    assert.equal(noCat.body.error, 'category_required')
  })

  test('hide and sold out both take an item off /menu but keep it in the settings', async () => {
    const c = await newCategory('إخفاء')
    const i = await newItem(c.id)
    for (const flag of [{ isHidden: true }, { isAvailable: false }]) {
      const res = await post(`/staff/admin/menu/items/${i.id}`, flag)
      assert.equal(res.status, 200, JSON.stringify(res.body))
      assert.ok(!(await publicItems()).some((x) => x.id === i.id))
      assert.ok((await adminMenu()).categories.some((x) => x.items.some((y) => y.id === i.id)))
      await post(`/staff/admin/menu/items/${i.id}`, { isHidden: false, isAvailable: true })
      assert.ok((await publicItems()).some((x) => x.id === i.id))
    }
  })

  test('reorders items inside a category', async () => {
    const c = await newCategory('ترتيب')
    const a = await newItem(c.id, { nameAr: 'أ' })
    const b = await newItem(c.id, { nameAr: 'ب' })
    const moved = await post(`/staff/admin/menu/items/${b.id}/move`, { direction: 'up' })
    assert.equal(moved.status, 200, JSON.stringify(moved.body))
    assert.deepEqual(
      AdminCategory.parse(moved.body).items.map((i) => i.id),
      [b.id, a.id],
    )
  })

  test('full save: renames, swaps size labels, drops and adds sizes and add-ons, moves category', async () => {
    const c = await newCategory('تعديل')
    const other = await newCategory('تعديل ٢')
    const i = await newItem(c.id, {
      variants: [
        { label: 'صغير', price: 5 },
        { label: 'كبير', price: 9 },
        { label: 'وسط', price: 7 },
      ],
      addons: [
        { name: 'ثومية', price: 1 },
        { name: 'بطاطا', price: 3 },
      ],
    })
    const [small, large] = i.variants
    const res = await post(`/staff/admin/menu/items/${i.id}/save`, {
      ...baseItem({ nameAr: 'اسم جديد', description: '', isFeatured: true }),
      categoryId: other.id,
      variants: [
        { id: small!.id, label: 'كبير', price: 6 },
        { id: large!.id, label: 'صغير', price: 4 },
        { label: 'عائلي', price: 20 },
      ],
      addons: [{ id: i.addons[1]!.id, name: 'بطاطا', price: 3.5 }],
    })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    const saved = AdminMenuItem.parse(res.body)
    assert.equal(saved.nameAr, 'اسم جديد')
    assert.equal(saved.categoryId, other.id)
    assert.equal(saved.description, null)
    assert.equal(saved.isFeatured, true)
    assert.deepEqual(
      saved.variants.map((v) => [v.id === small!.id ? 'S' : v.id === large!.id ? 'L' : 'new', v.label, v.price]),
      [
        ['S', 'كبير', 6],
        ['L', 'صغير', 4],
        ['new', 'عائلي', 20],
      ],
    )
    assert.deepEqual(
      saved.addons.map((a) => [a.name, a.price]),
      [['بطاطا', 3.5]],
    )

    const foreign = await post(`/staff/admin/menu/items/${i.id}/save`, {
      ...baseItem(),
      variants: [{ id: '00000000-0000-4000-8000-000000000000', label: 'x', price: 1 }],
    })
    assert.equal(foreign.body.error, 'variant_not_in_item')
  })
})

describe('menu photos', () => {
  test('uploads a photo, serves it publicly, shows it on /menu and removes the old one on replace', async () => {
    const up = await req('POST', '/staff/admin/menu/images', { form: photoForm(WEBP) })
    assert.equal(up.status, 201, JSON.stringify(up.body))
    assert.match(up.body.url, /^\/media\/menu\/[0-9a-f-]{36}\.webp$/)
    const img = await req('GET', up.body.url, { auth: false })
    assert.equal(img.status, 200)
    assert.equal(img.headers.get('content-type'), 'image/webp')
    assert.match(img.headers.get('cache-control') ?? '', /immutable/)

    const c = await newCategory('صور')
    const i = await newItem(c.id, { imageUrl: up.body.url })
    assert.equal((await publicItems()).find((x) => x.id === i.id)?.imageUrl, up.body.url)

    const up2 = await req('POST', '/staff/admin/menu/images', { form: photoForm(WEBP) })
    await post(`/staff/admin/menu/items/${i.id}/save`, {
      ...baseItem({ imageUrl: up2.body.url }),
      variants: i.variants,
    })
    assert.equal((await req('GET', up.body.url, { auth: false })).status, 404, 'old photo deleted')
    assert.equal((await req('GET', up2.body.url, { auth: false })).status, 200)
  })

  test('refuses non-images, anonymous uploads and outside paths', async () => {
    const txt = await req('POST', '/staff/admin/menu/images', { form: photoForm(Buffer.from('hello'), 'image/webp') })
    assert.equal(txt.status, 415)
    const anon = await req('POST', '/staff/admin/menu/images', { form: photoForm(WEBP), auth: false })
    assert.equal(anon.status, 401)
    assert.equal((await req('GET', '/media/menu/..%2F..%2Fpackage.json', { auth: false })).status, 404)
    const bad = await post('/staff/admin/menu/items', {
      categoryId: categoryIds[0],
      ...baseItem({ nameAr: 'رابط', imageUrl: '/media/../x.webp' as never }),
    })
    assert.equal(bad.status, 400)
  })
})

describe('deleting never breaks old orders', () => {
  test('a size or item that was ordered is archived, the order still loads, the name is free again', async () => {
    const c = await newCategory('أرشيف')
    const i = await newItem(c.id, {
      nameAr: 'مطلوب',
      variants: [
        { label: 'صغير', price: 5 },
        { label: 'كبير', price: 9 },
      ],
    })
    const [small, large] = i.variants
    const placed = await placeOrder(i.id, small!.id)

    // Dropping the ordered size archives it; it disappears from the settings and /menu.
    const saved = await post(`/staff/admin/menu/items/${i.id}/save`, {
      ...baseItem({ nameAr: 'مطلوب' }),
      variants: [
        { id: large!.id, label: 'كبير', price: 9 },
        { label: 'صغير', price: 5.5 },
      ],
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.ok(!saved.body.variants.some((v: any) => v.id === small!.id))
    const [archivedVariant] = await db.select().from(itemVariants).where(eq(itemVariants.id, small!.id))
    assert.ok(archivedVariant?.archivedAt, 'ordered size archived, not deleted')

    const del = await post(`/staff/admin/menu/items/${i.id}/delete`)
    assert.deepEqual(del.body, { deleted: true, archived: true })
    assert.ok(!(await publicItems()).some((x) => x.id === i.id))
    assert.ok(!(await adminMenu()).categories.some((x) => x.items.some((y) => y.id === i.id)))
    assert.equal((await post(`/staff/admin/menu/items/${i.id}/save`, baseItem())).status, 404)

    const old = await fetch(`${base}/orders/${placed.order.code}`, { headers: { 'x-order-token': placed.accessToken } })
    assert.equal(old.status, 200)
    const body = (await old.json()) as any
    assert.equal(body.items[0].nameAr ?? body.items[0].itemNameAr, 'مطلوب')

    // Ordering the archived item again is refused.
    app.rateLimits.create.reset()
    const again = await req('POST', '/orders', {
      auth: false,
      body: {
        type: 'dine_in',
        tableToken,
        paymentMethod: 'bop',
        items: [{ itemId: i.id, variantId: large!.id, qty: 1 }],
      },
    })
    assert.equal(again.status, 422)

    // Same name can be used again; deleting the category now archives it (an archived item remains).
    await newItem(c.id, { nameAr: 'مطلوب' })
    const delCat = await post(`/staff/admin/menu/categories/${c.id}/delete`)
    assert.deepEqual(delCat.body, { deleted: true, archived: true })
    assert.ok(!(await adminMenu()).categories.some((x) => x.id === c.id))
  })

  test('an item nobody ordered is deleted outright', async () => {
    const c = await newCategory('حذف')
    const i = await newItem(c.id)
    const del = await post(`/staff/admin/menu/items/${i.id}/delete`)
    assert.deepEqual(del.body, { deleted: true, archived: false })
    assert.equal((await db.select().from(items).where(eq(items.id, i.id))).length, 0)
  })
})
