import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { categories, itemAddons, items, itemVariants } from '../../db/schema'

/** Active categories with their available, shown items (nothing archived), variants and available addons, in display order. */
export function findPublicMenu(db: Db) {
  return db.query.categories.findMany({
    where: and(eq(categories.isActive, true), isNull(categories.archivedAt)),
    orderBy: [asc(categories.sort), asc(categories.id)],
    with: {
      items: {
        where: and(eq(items.isAvailable, true), eq(items.isHidden, false), isNull(items.archivedAt)),
        orderBy: [asc(items.sort), asc(items.nameAr)],
        with: {
          variants: { where: isNull(itemVariants.archivedAt), orderBy: [asc(itemVariants.sort), asc(itemVariants.label)] },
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
