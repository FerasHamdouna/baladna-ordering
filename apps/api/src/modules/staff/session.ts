import { createHmac, timingSafeEqual } from 'node:crypto'
import { StaffRole } from '@baladna/shared'

/**
 * Stateless staff session: `<base64url(json payload)>.<base64url(hmac-sha256)>`.
 * The same string is the httpOnly cookie, the `Authorization: Bearer` token and the Socket.IO
 * `auth.token`. Expiry is inside the signed payload; logout revokes by bumping
 * `staff.sessions_valid_after` (checked on every request, see auth.ts).
 */
export const STAFF_COOKIE = 'baladna_staff'

export interface SessionPayload {
  /** staff.id */
  sub: string
  role: StaffRole
  /** Issued at / expires at, epoch milliseconds. */
  iat: number
  exp: number
}

function sign(body: string, secret: string) {
  return createHmac('sha256', secret).update(body).digest('base64url')
}

export function signSession(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

export function verifySession(token: string, secret: string, now = Date.now()): SessionPayload | null {
  if (token.length > 1024) return null
  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(body, secret))
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<SessionPayload>
    if (typeof p.sub !== 'string' || typeof p.iat !== 'number' || typeof p.exp !== 'number') return null
    if (!StaffRole.safeParse(p.role).success || p.exp <= now) return null
    return p as SessionPayload
  } catch {
    return null
  }
}

/** Reads one cookie from a raw `Cookie` header (no @fastify/cookie needed for a single cookie). */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim())
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

export function sessionCookie(
  token: string,
  opts: { maxAgeSec: number; sameSite: 'lax' | 'strict' | 'none'; secure: boolean },
): string {
  const secure = opts.secure || opts.sameSite === 'none'
  const sameSite = opts.sameSite[0]!.toUpperCase() + opts.sameSite.slice(1)
  return [
    `${STAFF_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSec))}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}
