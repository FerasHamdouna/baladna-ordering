import { TABLE_CALL_LABEL_AR, TableCall, TableCallInput, type TableCallResponse } from '@baladna/shared'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Db } from '../../db/client'
import { tableCalls, tables } from '../../db/schema'
import { HttpError } from '../../errors'
import type { RateLimiter } from '../../rate-limit'
import type { StaffAuth } from '../staff/auth'
import { findActiveTableByToken } from '../orders/orders.repository'

export interface TableCallDeps {
  db: Db
  now: () => Date
  publish: (call: TableCall, event: 'new' | 'resolved') => void
}

type Row = typeof tableCalls.$inferSelect

function toTableCall(row: Row, tableNumber: number): TableCall {
  return TableCall.parse({
    id: row.id,
    tableNumber,
    type: row.type,
    typeLabel: TABLE_CALL_LABEL_AR[row.type],
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  })
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Customer: `POST /tables/:token/call` `{ type: 'waiter' | 'bill' }` (QR token of the table).
 * At most one open call per type per table (partial unique index); a repeat returns the open one.
 * Staff: `GET /staff/table-calls` (open calls, oldest first), `POST /staff/table-calls/:id/resolve`.
 */
export function tableCallRoutes(deps: TableCallDeps, auth: StaffAuth, limiter: RateLimiter) {
  const { db } = deps
  return async function (app: FastifyInstance) {
    app.post<{ Params: { token: string } }>(
      '/tables/:token/call',
      async (req: FastifyRequest<{ Params: { token: string } }>, reply) => {
        const token = req.params.token.trim()
        // Keyed by IP + table: restaurant Wi-Fi shares one IP across every table.
        const rl = limiter.check(`${req.ip}|${token}`)
        if (!rl.ok) {
          reply.header('retry-after', String(rl.retryAfterSec))
          throw new HttpError(429, 'rate_limited', 'طلبات كثيرة، استنى شوي وجرّب مرة ثانية')
        }
        const { type } = TableCallInput.parse(req.body)
        const table = token.length >= 8 && token.length <= 128 ? await findActiveTableByToken(db, token) : null
        if (!table) throw new HttpError(404, 'invalid_table', 'رمز الطاولة غير صالح، امسح QR الطاولة مرة ثانية')

        const [inserted] = await db
          .insert(tableCalls)
          .values({ tableId: table.id, type, createdAt: deps.now() })
          .onConflictDoNothing()
          .returning()
        let body: TableCallResponse
        if (inserted) {
          body = { call: toTableCall(inserted, table.number), alreadyOpen: false }
          deps.publish(body.call, 'new')
        } else {
          const [open] = await db
            .select()
            .from(tableCalls)
            .where(and(eq(tableCalls.tableId, table.id), eq(tableCalls.type, type), isNull(tableCalls.resolvedAt)))
            .limit(1)
          if (!open) throw new HttpError(409, 'conflict', 'حاول مرة ثانية')
          body = { call: toTableCall(open, table.number), alreadyOpen: true }
        }
        return reply.code(inserted ? 201 : 200).send(body)
      },
    )

    app.get('/staff/table-calls', { preHandler: auth.requireRole('cashier') }, async (_req, reply) => {
      const rows = await db
        .select({ call: tableCalls, number: tables.number })
        .from(tableCalls)
        .innerJoin(tables, eq(tables.id, tableCalls.tableId))
        .where(isNull(tableCalls.resolvedAt))
        .orderBy(desc(tableCalls.createdAt))
      return reply.header('cache-control', 'no-store').send(rows.reverse().map((r) => toTableCall(r.call, r.number)))
    })

    app.post<{ Params: { id: string } }>(
      '/staff/table-calls/:id/resolve',
      { preHandler: auth.requireRole('cashier') },
      async (req) => {
        if (!UUID_RE.test(req.params.id)) throw new HttpError(404, 'not_found', 'النداء غير موجود')
        const [row] = await db.select().from(tableCalls).where(eq(tableCalls.id, req.params.id)).limit(1)
        if (!row) throw new HttpError(404, 'not_found', 'النداء غير موجود')
        const [t] = await db.select().from(tables).where(eq(tables.id, row.tableId)).limit(1)
        if (row.resolvedAt) return toTableCall(row, t!.number) // idempotent
        const [updated] = await db
          .update(tableCalls)
          .set({ resolvedAt: deps.now(), resolvedBy: req.staff!.id })
          .where(and(eq(tableCalls.id, row.id), isNull(tableCalls.resolvedAt)))
          .returning()
        if (!updated) {
          const [again] = await db.select().from(tableCalls).where(eq(tableCalls.id, row.id)).limit(1)
          return toTableCall(again!, t!.number)
        }
        const call = toTableCall(updated, t!.number)
        deps.publish(call, 'resolved')
        return call
      },
    )
  }
}
