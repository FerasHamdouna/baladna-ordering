import { FindTableInput, type FindTableResponse } from '@baladna/shared'
import { and, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import type { Db } from '../../db/client'
import { tables } from '../../db/schema'
import { HttpError } from '../../errors'
import type { RateLimiter } from '../../rate-limit'
import { normalizeTableCode, tableCode } from './table-code'

/**
 * `POST /tables/find` `{ number, code }` → the table's QR token, for a customer who can't scan.
 * Guessing is throttled per IP and table number (the code has ~900k combinations).
 */
export function tableRoutes(db: Db, limiter: RateLimiter) {
  return async function (app: FastifyInstance) {
    app.post('/tables/find', async (req, reply) => {
      const input = FindTableInput.parse(req.body ?? {})
      const rl = limiter.check(`${req.ip}|${input.number}`)
      if (!rl.ok) {
        reply.header('retry-after', String(rl.retryAfterSec))
        throw new HttpError(429, 'rate_limited', 'محاولات كثيرة، اسأل الكاشير أو جرّب بعد شوي')
      }
      const [table] = await db
        .select()
        .from(tables)
        .where(and(eq(tables.number, input.number), eq(tables.isActive, true)))
        .limit(1)
      if (!table || tableCode(table.qrToken) !== normalizeTableCode(input.code)) {
        throw new HttpError(404, 'table_code_wrong', 'رقم الطاولة أو الكود مش مزبوط. الكود مكتوب تحت الـ QR')
      }
      return reply
        .header('cache-control', 'no-store')
        .send({ token: table.qrToken, number: table.number } satisfies FindTableResponse)
    })
  }
}
