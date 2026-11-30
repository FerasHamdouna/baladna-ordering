/**
 * End-to-end tests for the owner's home-page editor (`/staff/admin/home/*`) and the public
 * `GET /home`, against the database in DATABASE_URL. Works with its own offers, photos and test
 * category, deletes them afterwards and puts the section switches back; photos go to a temp folder.
 */
import assert from 'node:assert/strict'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import { AdminHome, AdminOffer, HomeContent, HomePhoto, type OfferInput } from '@baladna/shared'
import { eq, inArray, like } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { categories, homeOffers, homePhotos, items, settings, staff } from '../src/db/schema'
import { hashPin } from '../src/modules/staff/pin'
import { LocalMediaStorage } from '../src/storage/media-storage'

const PIN = '740606'
const PREFIX = `test-home-${Date.now()}`

let app: FastifyInstance
let base: string
let token = ''
let mediaDir = ''
let savedSections: unknown
const offerIds: string[] = []
const photoIds: string[] = []
const categoryIds: string[] = []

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
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers }
}
const post = (path: string, body: unknown = {}) => req('POST', path, { body })
const publicHome = async () => HomeContent.parse((await req('GET', '/home', { auth: false })).body)
const adminHome = async () => AdminHome.parse((await req('GET', '/staff/admin/home')).body)

const baseOffer = (over: Partial<OfferInput> = {}): OfferInput => ({
  tag: 'عرض اليوم',
  title: `${PREFIX} عرض`,
  description: 'وصف قصير',
  price: 25,
  oldPrice: 30,
  endsAt: null,
  itemId: null,
  imageUrl: null,
  isActive: true,
  ...over,
})

async function newOffer(over: Partial<OfferInput> = {}) {
  const res = await post('/staff/admin/home/offers', baseOffer(over))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  offerIds.push(res.body.id)
  return AdminOffer.parse(res.body)
}

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(20)])
async function upload(): Promise<string> {
  const form = new FormData()
  form.append('image', new Blob([new Uint8Array(WEBP)], { type: 'image/webp' }), 'photo.webp')
  const res = await req('POST', '/staff/admin/menu/images', { form })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.url
}
const fileExists = (url: string) =>
  access(join(mediaDir, 'menu', url.split('/').pop()!)).then(
    () => true,
    () => false,
  )

before(async () => {
  mediaDir = await mkdtemp(join(tmpdir(), 'baladna-media-'))
  app = await buildApp({ config, db, media: new LocalMediaStorage(mediaDir) }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`

  const [row] = await db.select().from(settings).where(eq(settings.key, 'home_sections'))
  savedSections = row?.value

  await db.insert(staff).values({ name: `${PREFIX}-admin`, role: 'admin', pinHash: await hashPin(PIN) })
  const login = await req('POST', '/staff/login', { body: { pin: PIN }, auth: false })
  assert.equal(login.status, 200, JSON.stringify(login.body))
  token = login.body.token
})

beforeEach(() => app.rateLimits.staffLogin.reset())

after(async () => {
  if (offerIds.length) await db.delete(homeOffers).where(inArray(homeOffers.id, offerIds))
  if (photoIds.length) await db.delete(homePhotos).where(inArray(homePhotos.id, photoIds))
  if (categoryIds.length) {
    await db.delete(items).where(inArray(items.categoryId, categoryIds))
    await db.delete(categories).where(inArray(categories.id, categoryIds))
  }
  if (savedSections === undefined) await db.delete(settings).where(eq(settings.key, 'home_sections'))
  else await db.update(settings).set({ value: savedSections }).where(eq(settings.key, 'home_sections'))
  await db.delete(staff).where(like(staff.name, `${PREFIX}%`))
  await rm(mediaDir, { recursive: true, force: true })
  await app.close()
  await sql.end()
})

describe('access', () => {
  test('the editor needs an admin session; GET /home is public and not cached', async () => {
    assert.equal((await req('GET', '/staff/admin/home', { auth: false })).status, 401)
    assert.equal((await req('POST', '/staff/admin/home/sections', { body: {}, auth: false })).status, 401)
    const res = await req('GET', '/home', { auth: false })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'no-cache')
    HomeContent.parse(res.body)
  })
})

describe('offers', () => {
  test('adds an offer last; it shows on the home page in ILS with a menu link', async () => {
    const o = await newOffer()
    assert.equal(o.price, 25)
    assert.equal(o.oldPrice, 30)
    assert.equal(o.href, '/menu')
    assert.equal(o.expired, false)
    assert.equal((await adminHome()).offers.at(-1)!.id, o.id)
    const shown = (await publicHome()).offers.find((x) => x.id === o.id)
    assert.ok(shown)
    assert.equal(shown.price, 25)
  })

  test('links to one item; a deleted item falls back to the whole menu', async () => {
    const cat = await post('/staff/admin/menu/categories', { nameAr: `${PREFIX} قسم` })
    assert.equal(cat.status, 201, JSON.stringify(cat.body))
    categoryIds.push(cat.body.id)
    const item = await post('/staff/admin/menu/items', {
      categoryId: cat.body.id,
      nameAr: 'صنف للعرض',
      description: null,
      imageUrl: null,
      isFeatured: false,
      variants: [{ label: 'عادي', price: 10 }],
      addons: [],
    })
    assert.equal(item.status, 201, JSON.stringify(item.body))

    const o = await newOffer({ itemId: item.body.id })
    assert.equal(o.href, `/menu?item=${item.body.id}`)
    assert.equal(o.itemName, 'صنف للعرض')

    const bad = await post('/staff/admin/home/offers', baseOffer({ itemId: '00000000-0000-4000-8000-000000000000' }))
    assert.equal(bad.status, 422)

    assert.equal((await post(`/staff/admin/menu/items/${item.body.id}/delete`)).status, 200)
    const after = (await adminHome()).offers.find((x) => x.id === o.id)!
    assert.equal(after.href, '/menu')
    assert.equal(after.itemName, null)
  })

  test('refuses an old price that is not above the offer price, and a missing title', async () => {
    const res = await post('/staff/admin/home/offers', baseOffer({ oldPrice: 20 }))
    assert.equal(res.status, 400)
    assert.equal(res.body.details[0].path, 'oldPrice')
    assert.equal((await post('/staff/admin/home/offers', baseOffer({ title: '  ' }))).status, 400)
    const o = await newOffer()
    assert.equal((await post(`/staff/admin/home/offers/${o.id}`, { price: 40 })).status, 400)
  })

  test('hidden and expired offers leave the home page by themselves but stay in the editor', async () => {
    const hidden = await newOffer()
    const ending = await newOffer({ endsAt: new Date(Date.now() + 60_000).toISOString() })
    let res = await post(`/staff/admin/home/offers/${hidden.id}`, { isActive: false })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.isActive, false)
    res = await post(`/staff/admin/home/offers/${ending.id}`, { endsAt: new Date(Date.now() - 1000).toISOString() })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.expired, true)

    const shown = (await publicHome()).offers.map((x) => x.id)
    assert.ok(!shown.includes(hidden.id))
    assert.ok(!shown.includes(ending.id))
    const admin = (await adminHome()).offers.map((x) => x.id)
    assert.ok(admin.includes(hidden.id) && admin.includes(ending.id))
  })

  test('moves an offer up, edits its photo and deletes it with its photo', async () => {
    const a = await newOffer({ title: `${PREFIX} أ` })
    const b = await newOffer({ title: `${PREFIX} ب` })
    const moved = AdminHome.parse((await post(`/staff/admin/home/offers/${b.id}/move`, { direction: 'up' })).body)
    const ids = moved.offers.map((x) => x.id)
    assert.ok(ids.indexOf(b.id) < ids.indexOf(a.id))

    const first = await upload()
    let res = await post(`/staff/admin/home/offers/${b.id}`, { imageUrl: first })
    assert.equal(res.body.imageUrl, first)
    const second = await upload()
    res = await post(`/staff/admin/home/offers/${b.id}`, { imageUrl: second })
    assert.equal(await fileExists(first), false, 'the replaced photo is deleted')

    res = await post(`/staff/admin/home/offers/${b.id}/delete`)
    assert.deepEqual(res.body, { deleted: true })
    assert.equal(await fileExists(second), false)
    assert.ok(!(await adminHome()).offers.some((x) => x.id === b.id))
    assert.equal((await post(`/staff/admin/home/offers/${b.id}/delete`)).status, 404)
  })
})

describe('kitchen photos', () => {
  test('adds, replaces, moves and removes a strip photo', async () => {
    const url = await upload()
    let res = await post('/staff/admin/home/photos', { imageUrl: url, alt: 'المطبخ' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const p = HomePhoto.parse(res.body)
    photoIds.push(p.id)
    assert.equal((await publicHome()).photos.at(-1)!.id, p.id)

    assert.equal((await post('/staff/admin/home/photos', { imageUrl: 'https://' })).status, 400)
    assert.equal((await post('/staff/admin/home/photos', { imageUrl: '/images/x.jpg' })).status, 400, 'uploads only')

    const next = await upload()
    res = await post(`/staff/admin/home/photos/${p.id}`, { imageUrl: next })
    assert.equal(res.body.imageUrl, next)
    assert.equal(await fileExists(url), false)

    const home = AdminHome.parse((await post(`/staff/admin/home/photos/${p.id}/move`, { direction: 'up' })).body)
    const ids = home.photos.map((x) => x.id)
    if (ids.length > 1) assert.equal(ids.at(-2), p.id)

    assert.deepEqual((await post(`/staff/admin/home/photos/${p.id}/delete`)).body, { deleted: true })
    assert.equal(await fileExists(next), false)
    assert.ok(!(await publicHome()).photos.some((x) => x.id === p.id))
  })
})

describe('sections', () => {
  test('hides and shows home sections; the rest keep their value', async () => {
    await post('/staff/admin/home/sections', { photos: true, offers: true, payment: true, visit: true })
    let res = await post('/staff/admin/home/sections', { offers: false, visit: false })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    let s = (await publicHome()).sections
    assert.equal(s.offers, false)
    assert.equal(s.visit, false)
    assert.equal(s.photos, true)
    res = await post('/staff/admin/home/sections', { offers: true })
    s = (await publicHome()).sections
    assert.equal(s.offers, true)
    assert.equal(s.visit, false)
    assert.equal((await post('/staff/admin/home/sections', { offers: 'yes' })).status, 400)
  })
})
