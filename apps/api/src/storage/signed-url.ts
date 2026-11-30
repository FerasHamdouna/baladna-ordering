import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Signed, expiring links to private receipts: `/<key>?exp=<unix>&sig=<hmac>`, where every key
 * starts with `receipts/` (so links look like `/receipts/2026-11-22/<uuid>.jpg?exp=…&sig=…`).
 * The HMAC covers key + expiry, so a link cannot be reused for another file or extended.
 * Only staff endpoints (cashier board, not built yet) should mint these.
 */
export function signReceiptPath(key: string, secret: string, ttlSec: number, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + ttlSec
  return `/${key}?exp=${exp}&sig=${sign(key, exp, secret)}`
}

export function verifyReceiptSignature(
  key: string,
  exp: string | undefined,
  sig: string | undefined,
  secret: string,
  now = Date.now(),
): boolean {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp)) return false
  if (Number(exp) * 1000 < now) return false
  const expected = Buffer.from(sign(key, Number(exp), secret))
  const got = Buffer.from(sig)
  return expected.length === got.length && timingSafeEqual(expected, got)
}

function sign(key: string, exp: number, secret: string) {
  return createHmac('sha256', secret).update(`${key}\n${exp}`).digest('base64url')
}
