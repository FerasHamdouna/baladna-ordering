import { StaffLoginInput, type StaffLoginResponse } from '@baladna/shared'
import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import type { Config } from '../../config'
import type { Db } from '../../db/client'
import { staff } from '../../db/schema'
import { HttpError } from '../../errors'
import type { LoginLockout, StaffAuth } from './auth'
import { verifyPin } from './pin'
import { sessionCookie, signSession } from './session'

/** `POST /staff/login`, `POST /staff/logout`, `GET /staff/me`. */
export function staffAuthRoutes(deps: { db: Db; config: Config; auth: StaffAuth; lockout: LoginLockout }) {
  const { db, config, auth, lockout } = deps
  const ttlMs = config.STAFF_SESSION_TTL_HOURS * 3600_000
  const cookieOpts = (maxAgeSec: number) => ({
    maxAgeSec,
    sameSite: config.STAFF_COOKIE_SAMESITE,
    secure: config.NODE_ENV === 'production',
  })

  return async function (app: FastifyInstance) {
    app.post('/staff/login', async (req, reply) => {
      const retry = lockout.lockedFor(req.ip)
      if (retry > 0) {
        reply.header('retry-after', String(retry))
        throw new HttpError(429, 'login_locked', 'محاولات كثيرة غلط، استنى شوي وجرّب مرة ثانية', {
          retryAfterSec: retry,
        })
      }
      const { pin } = StaffLoginInput.parse(req.body)

      // PIN-only login: check every active staff member, without stopping early, so the response
      // time does not tell how many hashes were tried.
      const rows = await db.select().from(staff).where(eq(staff.isActive, true))
      let match: (typeof rows)[number] | undefined
      for (const row of rows) if ((await verifyPin(pin, row.pinHash)) && !match) match = row

      if (!match) {
        lockout.fail(req.ip)
        throw new HttpError(401, 'invalid_pin', 'الرمز غلط')
      }
      lockout.succeed(req.ip)

      const now = Date.now()
      const token = signSession(
        { sub: match.id, role: match.role, iat: now, exp: now + ttlMs },
        config.STAFF_SESSION_SECRET,
      )
      const body: StaffLoginResponse = {
        staff: { id: match.id, name: match.name, role: match.role },
        token,
        expiresAt: new Date(now + ttlMs).toISOString(),
      }
      return reply
        .header('set-cookie', sessionCookie(token, cookieOpts(ttlMs / 1000)))
        .header('cache-control', 'no-store')
        .send(body)
    })

    /** Ends every session of this staff member (all devices) and clears the cookie. */
    app.post('/staff/logout', { preHandler: auth.requireRole('cashier', 'kitchen', 'admin') }, async (req, reply) => {
      await db.update(staff).set({ sessionsValidAfter: new Date() }).where(eq(staff.id, req.staff!.id))
      return reply.header('set-cookie', sessionCookie('', cookieOpts(0))).send({ ok: true })
    })

    app.get('/staff/me', { preHandler: auth.requireRole('cashier', 'kitchen', 'admin') }, async (req, reply) => {
      return reply.header('cache-control', 'no-store').send(req.staff)
    })
  }
}
