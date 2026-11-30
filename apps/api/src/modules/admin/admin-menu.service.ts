import { randomUUID } from 'node:crypto'
import type {
  AdminCategory,
  AdminMenu,
  AdminMenuItem,
  CreateCategoryInput,
  MenuDeleteResult,
  MenuItemParsed,
  MoveInput,
  UpdateCategoryInput,
  UpdateMenuItemInput,
} from '@baladna/shared'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { categories, itemAddons, items, itemVariants, orderItems } from '../../db/schema'
import { HttpError } from '../../errors'
import { toAgorot, toIls } from '../../money'
import type { MediaStorage } from '../../storage/media-storage'
import { findSetting, upsertSetting } from '../settings/settings.repository'
import { invalidateMenuCache } from '../menu/menu.service'

/**
 * The owner's menu editor. Old orders keep pointing at items and variants (`order_items` has no
 * cascade), so anything an order used is archived (`archived_at`, renamed to free its unique name)
 * instead of deleted; archived rows are left out of every list and of the customer menu.
 * Every change clears the public menu cache.
 */
export interface MenuDeps {
  db: Db
  media: MediaStorage
  now: () => Date
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const notFound = {
  category: () => new HttpError(404, 'category_not_found', 'ما لقينا هالقسم'),
  item: () => new HttpError(404, 'item_not_found', 'ما لقينا هالصنف'),
}
const isUuid = (id: string) => z.string().uuid().safeParse(id).success
/** Frees a unique name when a row is archived. Never shown: old orders keep their own snapshot. */
const archivedName = (name: string, id: string) => `${name} ~${id.slice(0, 8)}`

// ── Price review (printed menu vs old website), keyed by item name ──────────

const PRICE_REVIEW_KEY = 'menu_price_review'
const PriceReview = z.array(z.object({ item: z.string(), printed: z.string(), oldSite: z.string() }))

async function getPriceReview(db: Db) {
  const parsed = PriceReview.safeParse(await findSetting(db, PRICE_REVIEW_KEY))
  return parsed.success ? parsed.data : []
}

async function clearPriceReview(db: Db, itemName: string) {
  const review = await getPriceReview(db)
  const left = review.filter((r) => r.item !== itemName)
  if (left.length !== review.length) await upsertSetting(db, PRICE_REVIEW_KEY, left)
}

// ── Reading ─────────────────────────────────────────────────────────────────

function findMenuRows(db: Db, categoryId?: string) {
  return db.query.categories.findMany({
    where: categoryId
      ? and(isNull(categories.archivedAt), eq(categories.id, categoryId))
      : isNull(categories.archivedAt),
    orderBy: [asc(categories.sort), asc(categories.id)],
    with: {
      items: {
        where: isNull(items.archivedAt),
        orderBy: [asc(items.sort), asc(items.nameAr)],
        with: {
          variants: {
            where: isNull(itemVariants.archivedAt),
            orderBy: [asc(itemVariants.sort), asc(itemVariants.label)],
          },
          addons: { orderBy: [asc(itemAddons.sort), asc(itemAddons.name)] },
        },
      },
    },
  })
}
type CategoryRows = Awaited<ReturnType<typeof findMenuRows>>

function toAdminCategory(c: CategoryRows[number], review: z.infer<typeof PriceReview>): AdminCategory {
  return {
    id: c.id,
    nameAr: c.nameAr,
    isActive: c.isActive,
    items: c.items.map((i): AdminMenuItem => {
      const r = review.find((x) => x.item === i.nameAr)
      return {
        id: i.id,
        categoryId: i.categoryId,
        nameAr: i.nameAr,
        description: i.description,
        imageUrl: i.imageUrl,
        isAvailable: i.isAvailable,
        isHidden: i.isHidden,
        isFeatured: i.isFeatured,
        variants: i.variants.map((v) => ({ id: v.id, label: v.label, price: toIls(v.price) })),
        addons: i.addons.map((a) => ({ id: a.id, name: a.name, price: toIls(a.price), isAvailable: a.isAvailable })),
        priceReview: r ? { printed: r.printed, oldSite: r.oldSite } : null,
      }
    }),
  }
}

export async function getAdminMenu(db: Db): Promise<AdminMenu> {
  const review = await getPriceReview(db)
  return { categories: (await findMenuRows(db)).map((c) => toAdminCategory(c, review)) }
}

async function getAdminCategory(db: Db, id: string): Promise<AdminCategory> {
  const [row] = await findMenuRows(db, id)
  if (!row) throw notFound.category()
  return toAdminCategory(row, await getPriceReview(db))
}

async function getAdminItem(db: Db, id: string): Promise<AdminMenuItem> {
  const [row] = await db.select({ categoryId: items.categoryId }).from(items).where(eq(items.id, id)).limit(1)
  const found = row && (await getAdminCategory(db, row.categoryId)).items.find((i) => i.id === id)
  if (!found) throw notFound.item()
  return found
}

async function findCategory(db: Db | Tx, id: string) {
  const [row] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), isNull(categories.archivedAt)))
    .limit(1)
  if (!row) throw notFound.category()
  return row
}

async function findItem(db: Db, id: string) {
  if (!isUuid(id)) throw notFound.item()
  const item = await db.query.items.findFirst({
    where: and(eq(items.id, id), isNull(items.archivedAt)),
    with: { variants: { where: isNull(itemVariants.archivedAt) }, addons: true },
  })
  if (!item) throw notFound.item()
  return item
}

// ── Ordering ────────────────────────────────────────────────────────────────

/** Swaps a row with its neighbour and renumbers the list 0, 10, 20… */
async function move<T extends { id: string }>(
  list: T[],
  id: string,
  direction: MoveInput['direction'],
  write: (row: T, sort: number) => Promise<unknown>,
) {
  const i = list.findIndex((r) => r.id === id)
  const j = direction === 'up' ? i - 1 : i + 1
  if (i === -1 || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  for (const [k, row] of list.entries()) await write(row, k * 10)
}

const nextSort = (rows: { s: number | null }[]) => (rows[0]?.s ?? -10) + 10

// ── Categories ──────────────────────────────────────────────────────────────

async function assertCategoryNameFree(db: Db, nameAr: string, exceptId?: string) {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.nameAr, nameAr),
        isNull(categories.archivedAt),
        exceptId ? ne(categories.id, exceptId) : undefined,
      ),
    )
    .limit(1)
  if (row) throw new HttpError(409, 'category_name_taken', 'في قسم بنفس الاسم')
}

export async function createCategory(db: Db, input: CreateCategoryInput): Promise<AdminCategory> {
  await assertCategoryNameFree(db, input.nameAr)
  const sort = nextSort(await db.select({ s: sql<number>`max(${categories.sort})` }).from(categories))
  const id = `c-${randomUUID().slice(0, 8)}`
  await db.insert(categories).values({ id, nameAr: input.nameAr, sort })
  invalidateMenuCache()
  return getAdminCategory(db, id)
}

export async function updateCategory(db: Db, id: string, input: UpdateCategoryInput): Promise<AdminCategory> {
  await findCategory(db, id)
  if (input.nameAr) await assertCategoryNameFree(db, input.nameAr, id)
  await db.update(categories).set(input).where(eq(categories.id, id))
  invalidateMenuCache()
  return getAdminCategory(db, id)
}

export async function moveCategory(db: Db, id: string, input: MoveInput): Promise<AdminMenu> {
  await findCategory(db, id)
  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(isNull(categories.archivedAt))
      .orderBy(asc(categories.sort), asc(categories.id))
    await move(list, id, input.direction, (r, sort) =>
      tx.update(categories).set({ sort }).where(eq(categories.id, r.id)),
    )
  })
  invalidateMenuCache()
  return getAdminMenu(db)
}

/** Deletes the category and every item in it (items old orders used are archived). */
export async function deleteCategory(deps: MenuDeps, id: string): Promise<MenuDeleteResult> {
  const { db } = deps
  await findCategory(db, id)
  const live = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.categoryId, id), isNull(items.archivedAt)))
  for (const i of live) await removeItem(deps, i.id)

  const [left] = await db.select({ id: items.id }).from(items).where(eq(items.categoryId, id)).limit(1)
  if (left) {
    await db.update(categories).set({ archivedAt: deps.now(), isActive: false }).where(eq(categories.id, id))
  } else {
    await db.delete(categories).where(eq(categories.id, id))
  }
  invalidateMenuCache()
  return { deleted: true, archived: Boolean(left) }
}

// ── Items ───────────────────────────────────────────────────────────────────

async function assertItemNameFree(db: Db, categoryId: string, nameAr: string, exceptId?: string) {
  const [row] = await db
    .select({ id: items.id })
    .from(items)
    .where(
      and(
        eq(items.categoryId, categoryId),
        eq(items.nameAr, nameAr),
        isNull(items.archivedAt),
        exceptId ? ne(items.id, exceptId) : undefined,
      ),
    )
    .limit(1)
  if (row) throw new HttpError(409, 'item_name_taken', 'في صنف بنفس الاسم بهالقسم')
}

async function nextItemSort(db: Db | Tx, categoryId: string) {
  return nextSort(
    await db
      .select({ s: sql<number>`max(${items.sort})` })
      .from(items)
      .where(eq(items.categoryId, categoryId)),
  )
}

async function usedByOrders(db: Db | Tx, column: typeof orderItems.itemId | typeof orderItems.variantId, id: string) {
  const [row] = await db.select({ id: orderItems.id }).from(orderItems).where(eq(column, id)).limit(1)
  return Boolean(row)
}

export async function createItem(deps: MenuDeps, input: MenuItemParsed): Promise<AdminMenuItem> {
  const { db } = deps
  if (!input.categoryId) throw new HttpError(422, 'category_required', 'اختار القسم')
  await findCategory(db, input.categoryId)
  await assertItemNameFree(db, input.categoryId, input.nameAr)

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(items)
      .values({
        categoryId: input.categoryId!,
        nameAr: input.nameAr,
        description: input.description || null,
        imageUrl: input.imageUrl,
        isFeatured: input.isFeatured,
        sort: await nextItemSort(tx, input.categoryId!),
      })
      .returning({ id: items.id })
    await writeVariants(tx, row!.id, [], input.variants)
    await writeAddons(tx, row!.id, [], input.addons)
    return row!.id
  })
  invalidateMenuCache()
  return getAdminItem(db, id)
}

/**
 * Upserts an item's variants or addons in the given order. Rows are first moved to temporary
 * labels so two existing rows can swap names without tripping the unique (item, label) index.
 */
async function writeVariants(
  tx: Tx,
  itemId: string,
  existing: { id: string; label: string }[],
  wanted: MenuItemParsed['variants'],
) {
  const keep = new Set(wanted.flatMap((v) => (v.id ? [v.id] : [])))
  for (const v of existing.filter((x) => !keep.has(x.id))) {
    if (await usedByOrders(tx, orderItems.variantId, v.id)) {
      await tx
        .update(itemVariants)
        .set({ archivedAt: new Date(), label: archivedName(v.label, v.id) })
        .where(eq(itemVariants.id, v.id))
    } else {
      await tx.delete(itemVariants).where(eq(itemVariants.id, v.id))
    }
  }
  for (const id of keep)
    await tx
      .update(itemVariants)
      .set({ label: `~${id}` })
      .where(eq(itemVariants.id, id))
  for (const [k, v] of wanted.entries()) {
    const values = { label: v.label, price: toAgorot(v.price), sort: k * 10 }
    if (v.id) await tx.update(itemVariants).set(values).where(eq(itemVariants.id, v.id))
    else await tx.insert(itemVariants).values({ itemId, ...values })
  }
}

async function writeAddons(tx: Tx, itemId: string, existing: { id: string }[], wanted: MenuItemParsed['addons']) {
  const keep = new Set(wanted.flatMap((a) => (a.id ? [a.id] : [])))
  for (const a of existing.filter((x) => !keep.has(x.id))) await tx.delete(itemAddons).where(eq(itemAddons.id, a.id))
  for (const id of keep)
    await tx
      .update(itemAddons)
      .set({ name: `~${id}` })
      .where(eq(itemAddons.id, id))
  for (const [k, a] of wanted.entries()) {
    const values = { name: a.name, price: toAgorot(a.price), isAvailable: a.isAvailable, sort: k * 10 }
    if (a.id) await tx.update(itemAddons).set(values).where(eq(itemAddons.id, a.id))
    else await tx.insert(itemAddons).values({ itemId, ...values })
  }
}

/** Full edit from the item form. */
export async function saveItem(deps: MenuDeps, id: string, input: MenuItemParsed): Promise<AdminMenuItem> {
  const { db } = deps
  const item = await findItem(db, id)
  const categoryId = input.categoryId ?? item.categoryId
  if (categoryId !== item.categoryId) await findCategory(db, categoryId)
  await assertItemNameFree(db, categoryId, input.nameAr, id)

  const variantIds = new Set(item.variants.map((v) => v.id))
  const addonIds = new Set(item.addons.map((a) => a.id))
  if (input.variants.some((v) => v.id && !variantIds.has(v.id))) {
    throw new HttpError(422, 'variant_not_in_item', 'في حجم مش تابع لهالصنف')
  }
  if (input.addons.some((a) => a.id && !addonIds.has(a.id))) {
    throw new HttpError(422, 'addon_not_in_item', 'في إضافة مش تابعة لهالصنف')
  }

  await db.transaction(async (tx) => {
    await tx
      .update(items)
      .set({
        categoryId,
        nameAr: input.nameAr,
        description: input.description || null,
        imageUrl: input.imageUrl,
        isFeatured: input.isFeatured,
        ...(categoryId !== item.categoryId ? { sort: await nextItemSort(tx, categoryId) } : {}),
      })
      .where(eq(items.id, id))
    await writeVariants(tx, id, item.variants, input.variants)
    await writeAddons(tx, id, item.addons, input.addons)
  })
  if (item.imageUrl && item.imageUrl !== input.imageUrl) await deps.media.delete(item.imageUrl)
  // The owner saw and saved the prices: that settles the printed-vs-old-site question.
  await clearPriceReview(db, item.nameAr)
  invalidateMenuCache()
  return getAdminItem(db, id)
}

/** Quick toggles and price edits from the item list. */
export async function updateMenuItem(db: Db, id: string, input: UpdateMenuItemInput): Promise<AdminMenuItem> {
  const item = await findItem(db, id)
  const variantIds = new Set(item.variants.map((v) => v.id))
  const addonIds = new Set(item.addons.map((a) => a.id))
  if (input.variants?.some((v) => !variantIds.has(v.id))) {
    throw new HttpError(422, 'variant_not_in_item', 'في حجم مش تابع لهالصنف')
  }
  if (input.addons?.some((a) => !addonIds.has(a.id))) {
    throw new HttpError(422, 'addon_not_in_item', 'في إضافة مش تابعة لهالصنف')
  }

  await db.transaction(async (tx) => {
    const flags = {
      ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
      ...(input.isHidden !== undefined ? { isHidden: input.isHidden } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
    }
    if (Object.keys(flags).length > 0) await tx.update(items).set(flags).where(eq(items.id, id))
    for (const v of input.variants ?? []) {
      await tx
        .update(itemVariants)
        .set({ price: toAgorot(v.price) })
        .where(and(eq(itemVariants.id, v.id), eq(itemVariants.itemId, id)))
    }
    for (const a of input.addons ?? []) {
      if (a.price === undefined && a.isAvailable === undefined) continue
      await tx
        .update(itemAddons)
        .set({
          ...(a.price !== undefined ? { price: toAgorot(a.price) } : {}),
          ...(a.isAvailable !== undefined ? { isAvailable: a.isAvailable } : {}),
        })
        .where(and(eq(itemAddons.id, a.id), eq(itemAddons.itemId, id)))
    }
  })

  if (input.confirmPrices || input.variants) await clearPriceReview(db, item.nameAr)
  invalidateMenuCache()
  return getAdminItem(db, id)
}

export async function moveItem(db: Db, id: string, input: MoveInput): Promise<AdminCategory> {
  const item = await findItem(db, id)
  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: items.id })
      .from(items)
      .where(and(eq(items.categoryId, item.categoryId), isNull(items.archivedAt)))
      .orderBy(asc(items.sort), asc(items.nameAr))
    await move(list, id, input.direction, (r, sort) => tx.update(items).set({ sort }).where(eq(items.id, r.id)))
  })
  invalidateMenuCache()
  return getAdminCategory(db, item.categoryId)
}

/** Archives the item if any order used it, otherwise deletes it with its variants and addons. */
async function removeItem(deps: MenuDeps, id: string) {
  const { db } = deps
  const item = await findItem(db, id)
  const archived = await usedByOrders(db, orderItems.itemId, id)
  if (archived) {
    await db
      .update(items)
      .set({ archivedAt: deps.now(), nameAr: archivedName(item.nameAr, id), imageUrl: null })
      .where(eq(items.id, id))
  } else {
    await db.delete(items).where(eq(items.id, id))
  }
  if (item.imageUrl) await deps.media.delete(item.imageUrl)
  await clearPriceReview(db, item.nameAr)
  return archived
}

export async function deleteItem(deps: MenuDeps, id: string): Promise<MenuDeleteResult> {
  const archived = await removeItem(deps, id)
  invalidateMenuCache()
  return { deleted: true, archived }
}
