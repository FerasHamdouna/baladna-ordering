import { randomBytes } from 'node:crypto'
import type { AdminTable, CreateTableInput, UpdateTableInput } from '@baladna/shared'
import { asc, eq, max } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { tables } from '../../db/schema'
import { HttpError } from '../../errors'
import { tableCode } from '../tables/table-code'

/** Same shape as the seed's tokens (seed-ordering.ts): 16 url-safe characters, hard to guess. */
const newToken = () => randomBytes(12).toString('base64url')

const toAdminTable = (t: typeof tables.$inferSelect): AdminTable => ({
  id: t.id,
  number: t.number,
  qrToken: t.qrToken,
  code: tableCode(t.qrToken),
  isActive: t.isActive,
})

export async function listTables(db: Db): Promise<AdminTable[]> {
  return (await db.select().from(tables).orderBy(asc(tables.number))).map(toAdminTable)
}

export async function createTable(db: Db, input: CreateTableInput): Promise<AdminTable> {
  let number = input.number
  if (number === undefined) {
    const [row] = await db.select({ n: max(tables.number) }).from(tables)
    number = (row?.n ?? 0) + 1
  }
  const [taken] = await db.select({ id: tables.id }).from(tables).where(eq(tables.number, number)).limit(1)
  if (taken) throw new HttpError(409, 'table_exists', `طاولة ${number} موجودة`)
  const [created] = await db.insert(tables).values({ number, qrToken: newToken() }).returning()
  return toAdminTable(created!)
}

export async function updateTable(db: Db, id: string, input: UpdateTableInput): Promise<AdminTable> {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'table_not_found', 'ما لقينا هالطاولة')
  const [row] = await db
    .update(tables)
    .set({
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.newQr ? { qrToken: newToken() } : {}),
    })
    .where(eq(tables.id, id))
    .returning()
  if (!row) throw new HttpError(404, 'table_not_found', 'ما لقينا هالطاولة')
  return toAdminTable(row)
}
