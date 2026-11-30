import { createHash } from 'node:crypto'

/** No 0/O, 1/I/L: easy to read off a printed card and type on a phone. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/**
 * The short code printed under a table's QR code ("طاولة 3 · كود K7Q2"). Typed with the table
 * number when the customer can't scan, it proves they can see the card. Derived from the QR token,
 * so a new QR code (admin → «كود جديد») also changes it.
 */
export function tableCode(qrToken: string): string {
  const h = createHash('sha256').update(`table-code:${qrToken}`).digest()
  let code = ''
  for (let i = 0; i < 4; i++) code += ALPHABET[h[i]! % ALPHABET.length]
  return code
}

/** Customers type it in any case, with stray spaces. */
export const normalizeTableCode = (input: string) => input.toUpperCase().replace(/\s+/g, '')
