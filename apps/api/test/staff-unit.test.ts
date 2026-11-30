/** Staff auth building blocks that need no database. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLoginLockout, sessionTokenOf } from '../src/modules/staff/auth'
import { hashPin, verifyPin } from '../src/modules/staff/pin'
import { readCookie, sessionCookie, signSession, verifySession } from '../src/modules/staff/session'
import { availableActions, isInKitchen } from '../src/modules/staff/staff-orders.service'

const SECRET = 'x'.repeat(40)

test('PIN hash: scrypt, salted, verifies only the right PIN', async () => {
  const a = await hashPin('1234')
  const b = await hashPin('1234')
  assert.match(a, /^scrypt\$16384\$8\$1\$[\w-]+\$[\w-]+$/)
  assert.notEqual(a, b, 'random salt')
  assert.equal(await verifyPin('1234', a), true)
  assert.equal(await verifyPin('1235', a), false)
  assert.equal(await verifyPin('1234', 'garbage'), false)
})

test('session token: signed, expiring, tamper-proof', () => {
  const now = Date.now()
  const token = signSession({ sub: 'abc', role: 'cashier', iat: now, exp: now + 60_000 }, SECRET)
  assert.equal(verifySession(token, SECRET, now)?.sub, 'abc')
  assert.equal(verifySession(token, 'y'.repeat(40), now), null, 'wrong secret')
  assert.equal(verifySession(token, SECRET, now + 61_000), null, 'expired')
  const [body, sig] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ sub: 'abc', role: 'admin', iat: now, exp: now + 60_000 })).toString(
    'base64url',
  )
  assert.equal(verifySession(`${forged}.${sig}`, SECRET, now), null, 'role escalation')
  assert.equal(verifySession(`${body}.`, SECRET, now), null)
  assert.equal(verifySession('nonsense', SECRET, now), null)
})

test('session cookie: httpOnly, SameSite, Secure when none', () => {
  const c = sessionCookie('t.k', { maxAgeSec: 60, sameSite: 'lax', secure: false })
  assert.match(c, /^baladna_staff=t\.k; Path=\/; HttpOnly; SameSite=Lax; Max-Age=60$/)
  assert.match(sessionCookie('t', { maxAgeSec: 60, sameSite: 'none', secure: false }), /SameSite=None; .*Secure/)
  assert.equal(readCookie('a=1; baladna_staff=t.k; b=2', 'baladna_staff'), 't.k')
  assert.deepEqual(sessionTokenOf({ authorization: 'Bearer abc', cookie: 'baladna_staff=zzz' }), {
    token: 'abc',
    fromCookie: false,
  })
  assert.deepEqual(sessionTokenOf({ cookie: 'baladna_staff=zzz' }), { token: 'zzz', fromCookie: true })
})

test('login lockout: max failures per key, success clears, window slides', () => {
  let t = 0
  const l = createLoginLockout({ max: 3, windowMs: 10_000, now: () => t })
  l.fail('ip')
  l.fail('ip')
  assert.equal(l.lockedFor('ip'), 0)
  l.fail('ip')
  assert.equal(l.lockedFor('ip'), 10)
  assert.equal(l.lockedFor('other'), 0)
  t = 10_001
  assert.equal(l.lockedFor('ip'), 0, 'window passed')
  l.fail('ip')
  l.succeed('ip')
  assert.equal(l.lockedFor('ip'), 0)
  l.close()
})

test('kitchen visibility and available actions', () => {
  const at = new Date()
  assert.equal(isInKitchen({ status: 'confirmed', type: 'dine_in', arrivedAt: null }), true)
  assert.equal(isInKitchen({ status: 'confirmed', type: 'preorder', arrivedAt: null }), false)
  assert.equal(isInKitchen({ status: 'confirmed', type: 'preorder', arrivedAt: at }), true)
  assert.equal(isInKitchen({ status: 'served', type: 'dine_in', arrivedAt: null }), false)
  assert.deepEqual(availableActions({ status: 'payment_submitted', type: 'preorder', arrivedAt: null }), [
    'confirm_payment',
    'reject_payment',
    'arrived',
    'mark_spam',
  ])
  assert.deepEqual(availableActions({ status: 'confirmed', type: 'preorder', arrivedAt: null }), ['arrived'])
  assert.deepEqual(availableActions({ status: 'confirmed', type: 'pickup', arrivedAt: null }), ['start'])
  assert.deepEqual(availableActions({ status: 'ready', type: 'pickup', arrivedAt: null }), ['handover'])
  assert.deepEqual(availableActions({ status: 'picked_up', type: 'pickup', arrivedAt: null }), ['close'])
})
