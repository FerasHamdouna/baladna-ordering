import {
  type AdminHome,
  type AdminOffer,
  HOME_SECTIONS_DEFAULT,
  type HomeContent,
  type HomeOffer,
  type HomePhoto,
  HomeSections,
  type HomeSectionsInput,
  type HomePhotoInput,
  OfferInput,
  type MoveInput,
  type UpdateHomePhotoInput,
  type UpdateOfferInput,
} from '@baladna/shared'
import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { homeOffers, homePhotos, items } from '../../db/schema'
import { HttpError } from '../../errors'
import { toAgorot, toIls } from '../../money'
import type { MediaStorage } from '../../storage/media-storage'
import { findSetting, upsertSetting } from '../settings/settings.repository'

/**
 * The landing page the owner manages: which sections show, offers and the kitchen photo strip.
 * Nothing is cached, so `GET /home` reflects an edit at once. Uploaded photos that get replaced or
 * removed are deleted from media storage (`/images/...` starting photos are left alone).
 */
export interface HomeDeps {
  db: Db
  media: MediaStorage
  now: () => Date
}

const SECTIONS_KEY = 'home_sections'

const notFound = {
  offer: () => new HttpError(404, 'offer_not_found', 'ما لقينا هالعرض'),
  photo: () => new HttpError(404, 'photo_not_found', 'ما لقينا هالصورة'),
}

// ── Sections ────────────────────────────────────────────────────────────────

export async function getHomeSections(db: Db): Promise<HomeSections> {
  const saved = HomeSections.partial().safeParse(await findSetting(db, SECTIONS_KEY))
  return { ...HOME_SECTIONS_DEFAULT, ...(saved.success ? saved.data : {}) }
}

export async function updateHomeSections(db: Db, input: HomeSectionsInput): Promise<HomeSections> {
  const next = { ...(await getHomeSections(db)), ...input }
  await upsertSetting(db, SECTIONS_KEY, next)
  return next
}

// ── Offers ──────────────────────────────────────────────────────────────────

type OfferRow = typeof homeOffers.$inferSelect & { itemName: string | null; itemLive: boolean | null }

const offerSelect = {
  offer: homeOffers,
  itemName: items.nameAr,
  // An archived or hidden item can't be opened on the menu: link to the whole menu instead.
  itemLive: sql<boolean | null>`${items.archivedAt} is null and ${items.isHidden} = false`,
}

async function offerRows(db: Db, where?: ReturnType<typeof and>): Promise<OfferRow[]> {
  const rows = await db
    .select(offerSelect)
    .from(homeOffers)
    .leftJoin(items, eq(items.id, homeOffers.itemId))
    .where(where)
    .orderBy(asc(homeOffers.sort), asc(homeOffers.createdAt))
  return rows.map((r) => ({ ...r.offer, itemName: r.itemName, itemLive: r.itemLive }))
}

function toHomeOffer(r: OfferRow): HomeOffer {
  const linked = r.itemId && r.itemLive
  return {
    id: r.id,
    tag: r.tag,
    title: r.title,
    description: r.description,
    price: toIls(r.price),
    oldPrice: r.oldPrice === null ? null : toIls(r.oldPrice),
    endsAt: r.endsAt?.toISOString() ?? null,
    href: linked ? `/menu?item=${r.itemId}` : '/menu',
    imageUrl: r.imageUrl,
  }
}

function toAdminOffer(r: OfferRow, now: Date): AdminOffer {
  return {
    ...toHomeOffer(r),
    itemId: r.itemId,
    itemName: r.itemLive ? r.itemName : null,
    isActive: r.isActive,
    expired: r.endsAt !== null && r.endsAt <= now,
  }
}

async function findOffer(deps: HomeDeps, id: string): Promise<AdminOffer> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound.offer()
  const [row] = await offerRows(deps.db, and(eq(homeOffers.id, id)))
  if (!row) throw notFound.offer()
  return toAdminOffer(row, deps.now())
}

async function assertItemExists(db: Db, itemId: string | null) {
  if (!itemId) return
  const [row] = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.id, itemId), isNull(items.archivedAt)))
    .limit(1)
  if (!row) throw new HttpError(422, 'item_not_found', 'الصنف اللي اخترته مش موجود بالمنيو')
}

const offerValues = (o: OfferInput) => ({
  tag: o.tag,
  title: o.title,
  description: o.description || null,
  price: toAgorot(o.price),
  oldPrice: o.oldPrice === null ? null : toAgorot(o.oldPrice),
  endsAt: o.endsAt ? new Date(o.endsAt) : null,
  itemId: o.itemId,
  imageUrl: o.imageUrl,
  isActive: o.isActive,
})

export async function createOffer(deps: HomeDeps, input: OfferInput): Promise<AdminOffer> {
  await assertItemExists(deps.db, input.itemId)
  const [{ s } = { s: null }] = await deps.db
    .select({ s: sql<number | null>`max(${homeOffers.sort})` })
    .from(homeOffers)
  const [row] = await deps.db
    .insert(homeOffers)
    .values({ ...offerValues(input), sort: (s ?? -10) + 10 })
    .returning({ id: homeOffers.id })
  return findOffer(deps, row!.id)
}

export async function updateOffer(deps: HomeDeps, id: string, input: UpdateOfferInput): Promise<AdminOffer> {
  const cur = await findOffer(deps, id)
  const merged = OfferInput.parse({
    tag: cur.tag,
    title: cur.title,
    description: cur.description,
    price: cur.price,
    oldPrice: cur.oldPrice,
    endsAt: cur.endsAt,
    itemId: cur.itemId,
    imageUrl: cur.imageUrl,
    isActive: cur.isActive,
    ...input,
  })
  if (input.itemId !== undefined) await assertItemExists(deps.db, merged.itemId)
  await deps.db.update(homeOffers).set(offerValues(merged)).where(eq(homeOffers.id, id))
  if (cur.imageUrl && cur.imageUrl !== merged.imageUrl) await deps.media.delete(cur.imageUrl)
  return findOffer(deps, id)
}

export async function deleteOffer(deps: HomeDeps, id: string): Promise<{ deleted: true }> {
  const cur = await findOffer(deps, id)
  await deps.db.delete(homeOffers).where(eq(homeOffers.id, id))
  if (cur.imageUrl) await deps.media.delete(cur.imageUrl)
  return { deleted: true }
}

/** Swaps a row with its neighbour and renumbers the list 0, 10, 20… */
async function reorder(
  db: Db,
  table: typeof homeOffers | typeof homePhotos,
  id: string,
  direction: MoveInput['direction'],
) {
  await db.transaction(async (tx) => {
    const list = await tx.select({ id: table.id }).from(table).orderBy(asc(table.sort), asc(table.createdAt))
    const i = list.findIndex((r) => r.id === id)
    const j = direction === 'up' ? i - 1 : i + 1
    if (i === -1 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j]!, list[i]!]
    for (const [k, row] of list.entries())
      await tx
        .update(table)
        .set({ sort: k * 10 })
        .where(eq(table.id, row.id))
  })
}

export async function moveOffer(deps: HomeDeps, id: string, input: MoveInput): Promise<AdminHome> {
  await findOffer(deps, id)
  await reorder(deps.db, homeOffers, id, input.direction)
  return getAdminHome(deps)
}

// ── Photos ──────────────────────────────────────────────────────────────────

const listPhotos = (db: Db): Promise<HomePhoto[]> =>
  db
    .select({ id: homePhotos.id, imageUrl: homePhotos.imageUrl, alt: homePhotos.alt })
    .from(homePhotos)
    .orderBy(asc(homePhotos.sort), asc(homePhotos.createdAt))

async function findPhoto(db: Db, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound.photo()
  const [row] = await db.select().from(homePhotos).where(eq(homePhotos.id, id)).limit(1)
  if (!row) throw notFound.photo()
  return row
}

const toPhoto = (r: typeof homePhotos.$inferSelect): HomePhoto => ({ id: r.id, imageUrl: r.imageUrl, alt: r.alt })

export async function addPhoto(db: Db, input: HomePhotoInput & { alt: string }): Promise<HomePhoto> {
  const [{ s } = { s: null }] = await db.select({ s: sql<number | null>`max(${homePhotos.sort})` }).from(homePhotos)
  const [row] = await db
    .insert(homePhotos)
    .values({ imageUrl: input.imageUrl, alt: input.alt, sort: (s ?? -10) + 10 })
    .returning()
  return toPhoto(row!)
}

export async function updatePhoto(deps: HomeDeps, id: string, input: UpdateHomePhotoInput): Promise<HomePhoto> {
  const cur = await findPhoto(deps.db, id)
  const [row] = await deps.db.update(homePhotos).set(input).where(eq(homePhotos.id, id)).returning()
  if (input.imageUrl && input.imageUrl !== cur.imageUrl) await deps.media.delete(cur.imageUrl)
  return toPhoto(row!)
}

export async function deletePhoto(deps: HomeDeps, id: string): Promise<{ deleted: true }> {
  const cur = await findPhoto(deps.db, id)
  await deps.db.delete(homePhotos).where(eq(homePhotos.id, id))
  await deps.media.delete(cur.imageUrl)
  return { deleted: true }
}

export async function movePhoto(deps: HomeDeps, id: string, input: MoveInput): Promise<AdminHome> {
  await findPhoto(deps.db, id)
  await reorder(deps.db, homePhotos, id, input.direction)
  return getAdminHome(deps)
}

// ── Reads ───────────────────────────────────────────────────────────────────

export async function getAdminHome(deps: HomeDeps): Promise<AdminHome> {
  const now = deps.now()
  return {
    sections: await getHomeSections(deps.db),
    offers: (await offerRows(deps.db)).map((r) => toAdminOffer(r, now)),
    photos: await listPhotos(deps.db),
  }
}

/** Public: shown offers that have not ended, the strip photos and the section switches. */
export async function getHomeContent(deps: HomeDeps): Promise<HomeContent> {
  const live = and(eq(homeOffers.isActive, true), or(isNull(homeOffers.endsAt), gt(homeOffers.endsAt, deps.now())))
  return {
    sections: await getHomeSections(deps.db),
    offers: (await offerRows(deps.db, live)).map(toHomeOffer),
    photos: await listPhotos(deps.db),
  }
}
