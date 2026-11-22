import { asc, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { categories, itemAddons, items, itemVariants } from '../../db/schema'

/** Active categories with their available items, variants and available addons, in display order. */
export function findPublicMenu(db: Db) {
  return db.query.categories.findMany({
    where: eq(categories.isActive, true),
    orderBy: [asc(categories.sort), asc(categories.id)],
    with: {
      items: {
        where: eq(items.isAvailable, true),
        orderBy: [asc(items.sort), asc(items.nameAr)],
        with: {
          variants: { orderBy: [asc(itemVariants.sort), asc(itemVariants.label)] },
          addons: {
            where: eq(itemAddons.isAvailable, true),
            orderBy: [asc(itemAddons.sort), asc(itemAddons.name)],
          },
        },
      },
    },
  })
}

export type PublicMenuRows = Awaited<ReturnType<typeof findPublicMenu>>
