import type { StaffMe, StaffRole } from '@baladna/shared'
import { eq } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'
import type { Config } from '../../config'
import type { Db } from '../../db/client'
import { staff } from '../../db/schema'
import { HttpError } from '../../errors'
import { readCookie, STAFF_COOKIE, verifySession } from './session'
import { isOriginAllowed } from '../../cors'

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireRole` for staff routes. */
    staff: StaffMe | null
  }
}

/**
 * Failed-login counter per key (client IP). After `max` failures within `windowMs` the key is
 * locked until the oldest failure leaves the window. A success clears the key. In memory, like
 * src/rate-limit.ts: one Render instance, resets on restart.
 *
 * Restaurant Wi-Fi shares one public IP, so a customer typing wrong PINs can lock the counter
 * tablet out for the window; keep the window short-ish (STAFF_LOGIN_LOCKOUT_SEC).
 */
export function createLoginLockout(opts: { max: number; windowMs: number; now?: () => number }) {
  const now = opts.now ?? Date.now
  const failures = new Map<string, number[]>()
  const live = (key: string) => (failures.get(key) ?? []).filter((t) => t > now() - opts.windowMs)

  const timer = setInterval(() => {
    for (const k of failures.keys()) if (live(k).length === 0) failures.delete(k)
  }, opts.windowMs)
  timer.unref()

  return {
    /** Seconds until the key may try again, or 0 when not locked. */
    lockedFor(key: string): number {
      const list = live(key)
      if (list.length < opts.max) return 0
      return Math.max(1, Math.ceil((list[list.length - opts.max]! + opts.windowMs - now()) / 1000))
    },
    fail(key: string) {
      const list = live(key)
      list.push(now())
      failures.set(key, list)
    },
    succeed(key: string) {
      failures.delete(key)
    },
    reset: () => failures.clear(),
    close: () => clearInterval(timer),
  }
}
export type LoginLockout = ReturnType<typeof createLoginLockout>

export interface StaffAuth {
  /** Verifies a session token and re-checks the staff row (active, not logged out since). */
  authenticate(token: string | undefined): Promise<StaffMe | null>
  /** Fastify preHandler: 401 without a valid session, 403 when the role is not allowed. Admin always passes. */
  requireRole(...roles: StaffRole[]): (req: FastifyRequest) => Promise<void>
}

/** Session from `Authorization: Bearer <token>` or the httpOnly cookie. */
export function sessionTokenOf(headers: { authorization?: string; cookie?: string }) {
  const auth = headers.authorization
  if (auth?.startsWith('Bearer ')) return { token: auth.slice(7).trim(), fromCookie: false }
  const cookie = readCookie(headers.cookie, STAFF_COOKIE)
  return cookie ? { token: cookie, fromCookie: true } : null
}

export function createStaffAuth(db: Db, config: Config): StaffAuth {
  async function authenticate(token: string | undefined): Promise<StaffMe | null> {
    if (!token) return null
    const payload = verifySession(token, config.STAFF_SESSION_SECRET)
    if (!payload) return null
    const [row] = await db.select().from(staff).where(eq(staff.id, payload.sub)).limit(1)
    if (!row || !row.isActive) return null
    if (row.sessionsValidAfter && payload.iat < row.sessionsValidAfter.getTime()) return null
    // The role comes from the DB, so a demotion takes effect without waiting for the token to expire.
    return { id: row.id, name: row.name, role: row.role }
  }

  function requireRole(...roles: StaffRole[]) {
    return async (req: FastifyRequest) => {
      const found = sessionTokenOf(req.headers)
      if (found?.fromCookie && req.method !== 'GET' && req.method !== 'HEAD') {
        // CSRF: a cookie-authenticated write must come from one of our own web origins.
        const origin = req.headers.origin
        if (origin && !isOriginAllowed(config, origin)) {
          throw new HttpError(403, 'bad_origin', 'الطلب من مصدر غير مسموح')
        }
      }
      const me = await authenticate(found?.token)
      if (!me) throw new HttpError(401, 'staff_auth_required', 'سجّل الدخول برمز الموظف')
      if (me.role !== 'admin' && !roles.includes(me.role)) {
        throw new HttpError(403, 'forbidden', 'هالإجراء مش مسموح لدورك')
      }
      req.staff = me
    }
  }

  return { authenticate, requireRole }
}
