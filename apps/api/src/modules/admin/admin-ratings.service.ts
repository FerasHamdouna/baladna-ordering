import type { AdminRatings } from '@baladna/shared'
import { count, desc, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { orders, ratings, tables } from '../../db/schema'

const LIMIT = 200

/** Customer ratings for the owner, newest first; the summary always covers every rating. */
export async function listRatings(db: Db, stars?: number): Promise<AdminRatings> {
  const perStar = await db.select({ stars: ratings.stars, n: count() }).from(ratings).groupBy(ratings.stars)
  const byStars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  for (const r of perStar) byStars[r.stars as 1 | 2 | 3 | 4 | 5] = r.n
  const total = perStar.reduce((s, r) => s + r.n, 0)
  const sum = perStar.reduce((s, r) => s + r.n * r.stars, 0)

  const rows = await db
    .select({
      orderCode: orders.code,
      orderType: orders.type,
      tableNumber: tables.number,
      customerName: orders.customerName,
      stars: ratings.stars,
      comment: ratings.comment,
      createdAt: ratings.createdAt,
    })
    .from(ratings)
    .innerJoin(orders, eq(orders.id, ratings.orderId))
    .leftJoin(tables, eq(tables.id, orders.tableId))
    .where(stars ? eq(ratings.stars, stars) : undefined)
    .orderBy(desc(ratings.createdAt))
    .limit(LIMIT)

  return {
    average: total ? Math.round((sum / total) * 10) / 10 : null,
    count: total,
    byStars,
    ratings: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  }
}
