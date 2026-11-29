/** Pure helpers; no database needed. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PalestinianMobile } from '@baladna/shared'
import { detectImage } from '../src/modules/orders/image'
import { createRateLimiter } from '../src/rate-limit'
import { businessDate, isWithinHours } from '../src/time'

test('PalestinianMobile normalises and rejects', () => {
  for (const ok of ['0599123456', '+970599123456', '00972 56 123 4567', '599-123-456']) {
    assert.match(PalestinianMobile.parse(ok), /^05[69]\d{7}$/, ok)
  }
  for (const bad of ['0521234567', '12345', '05991234567', '']) {
    assert.equal(PalestinianMobile.safeParse(bad).success, false, bad)
  }
})

test('detectImage uses magic bytes', () => {
  assert.equal(detectImage(Buffer.from([0xff, 0xd8, 0xff, 0xdb]))?.ext, 'jpg')
  assert.equal(detectImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext, 'png')
  assert.equal(detectImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))?.ext, 'webp')
  assert.equal(detectImage(Buffer.from('%PDF-1.4')), null)
  assert.equal(detectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null)
})

test('isWithinHours handles windows past midnight (Gaza time)', () => {
  // 2026-11-22 is winter time in Gaza (UTC+2).
  const at = (hhmm: string) => new Date(`2026-11-22T${hhmm}:00+02:00`)
  const day = { open: '11:00', close: '23:00' }
  assert.equal(isWithinHours(at('12:00'), day), true)
  assert.equal(isWithinHours(at('23:30'), day), false)
  const late = { open: '11:00', close: '01:00' }
  assert.equal(isWithinHours(at('00:30'), late), true)
  assert.equal(isWithinHours(at('02:00'), late), false)
})

test('rate limiter: sliding window', () => {
  let t = 0
  const rl = createRateLimiter({ max: 2, windowMs: 1000, now: () => t })
  assert.equal(rl.check('a').ok, true)
  assert.equal(rl.check('a').ok, true)
  assert.equal(rl.check('a').ok, false)
  assert.equal(rl.check('b').ok, true)
  t = 1001
  assert.equal(rl.check('a').ok, true)
  rl.close()
})

test('the business day starts at 05:00 Gaza time, so late-night orders stay on the evening before', () => {
  // Gaza is UTC+2 in late November.
  const gaza = (iso: string) => new Date(`${iso}+02:00`)
  assert.equal(businessDate(gaza('2026-11-29T20:00:00')), '2026-11-29')
  assert.equal(businessDate(gaza('2026-11-29T23:59:00')), '2026-11-29')
  assert.equal(businessDate(gaza('2026-11-30T00:30:00')), '2026-11-29')
  assert.equal(businessDate(gaza('2026-11-30T04:59:00')), '2026-11-29')
  assert.equal(businessDate(gaza('2026-11-30T05:00:00')), '2026-11-30')
  assert.equal(businessDate(gaza('2026-11-30T11:00:00')), '2026-11-30')
})
