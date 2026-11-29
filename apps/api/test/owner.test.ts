/**
 * Launch setup (`npm run staff:create-admin`): the owner's private PIN, and public dev PINs off.
 * Runs against DATABASE_URL with its own stand-in accounts; real staff rows are switched off
 * during the run and put back exactly as they were afterwards.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { eq, like } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { config } from '../src/config'
import { db, sql } from '../src/db/client'
import { staff } from '../src/db/schema'
import { DEV_STAFF, OwnerSetupError, setUpOwner } from '../src/modules/staff/owner'
import { hashPin } from '../src/modules/staff/pin'

const PREFIX = `test-owner-${Date.now()}`
let app: FastifyInstance
let base: string
let saved: (typeof staff.$inferSelect)[] = []

const login = async (pin: string) =>
  (
    await fetch(`${base}/staff/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin }),
    })
  ).status

/** Stand-ins for the dev seed's accounts, on the same public PINs (the real rows are left alone). */
const FAKE_DEV = DEV_STAFF.map((s) => ({ ...s, name: `${PREFIX}-dev-${s.role}` }))

before(async () => {
  // Real accounts step aside for the test (restored in after()), so the public PINs below are unique.
  saved = await db.select().from(staff)
  await db.update(staff).set({ isActive: false })
  for (const s of FAKE_DEV) await db.insert(staff).values({ name: s.name, role: s.role, pinHash: await hashPin(s.pin) })
  app = await buildApp({ config, db }, { logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
})

beforeEach(() => app.rateLimits.staffLogin.reset())

after(async () => {
  await db.delete(staff).where(like(staff.name, `${PREFIX}%`))
  for (const s of saved) {
    await db
      .update(staff)
      .set({ isActive: s.isActive, role: s.role, pinHash: s.pinHash, sessionsValidAfter: s.sessionsValidAfter })
      .where(eq(staff.id, s.id))
  }
  await app.close()
  await sql.end()
})

describe('owner setup', () => {
  test('refuses public, malformed and already-used PINs', async () => {
    await assert.rejects(setUpOwner(db, { name: `${PREFIX}-a`, pin: '9999' }), OwnerSetupError)
    await assert.rejects(setUpOwner(db, { name: `${PREFIX}-a`, pin: '12' }), OwnerSetupError)
    await assert.rejects(setUpOwner(db, { name: 'x', pin: '748263' }), OwnerSetupError)
    await db.insert(staff).values({ name: `${PREFIX}-taken`, role: 'cashier', pinHash: await hashPin('748111') })
    await assert.rejects(setUpOwner(db, { name: `${PREFIX}-a`, pin: '748111' }), /مستخدم/)
  })

  test('creates the owner and turns off every public-PIN account', async () => {
    assert.equal(await login('9999'), 200, 'dev admin works before')
    const r = await setUpOwner(db, { name: `${PREFIX}-owner`, pin: '748263' })
    assert.equal(r.created, true)
    assert.equal(r.owner.role, 'admin')
    for (const s of FAKE_DEV) assert.ok(r.deactivated.includes(s.name), s.name)

    for (const s of FAKE_DEV) assert.equal(await login(s.pin), 401, `${s.pin} no longer opens anything`)
    assert.equal(await login('748263'), 200)
    // An account with its own private PIN stays on.
    const [kept] = await db
      .select()
      .from(staff)
      .where(eq(staff.name, `${PREFIX}-taken`))
    assert.equal(kept!.isActive, true)
  })

  test('running it again with the same name resets the PIN', async () => {
    const r = await setUpOwner(db, { name: `${PREFIX}-owner`, pin: '748264' })
    assert.equal(r.created, false)
    assert.equal(await login('748263'), 401)
    assert.equal(await login('748264'), 200)
  })
})
