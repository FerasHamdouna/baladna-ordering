import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto'

/**
 * Staff PINs are hashed with scrypt (node:crypto, no native deps): `scrypt$N$r$p$<salt>$<hash>`,
 * salt and hash base64url. A 4–6 digit PIN has little entropy, so the slow hash only protects a
 * leaked database for a while; the real protection is the per-IP lockout on `POST /staff/login`.
 */
const N = 16384
const R = 8
const P = 1
const KEYLEN = 32

function scryptAsync(pin: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pin, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  )
}

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(pin, salt, KEYLEN, { N, r: R, p: P })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`
}

/** Constant-time check of `pin` against a stored hash. Malformed hashes never match. */
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [n, r, p] = parts.slice(1, 4).map(Number)
  if (!n || !r || !p) return false
  const salt = Buffer.from(parts[4]!, 'base64url')
  const expected = Buffer.from(parts[5]!, 'base64url')
  if (expected.length === 0) return false
  const key = await scryptAsync(pin, salt, expected.length, { N: n, r, p })
  return timingSafeEqual(key, expected)
}
