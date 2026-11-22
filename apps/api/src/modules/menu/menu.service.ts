import { createHash } from 'node:crypto'
import { MenuResponse } from '@baladna/shared'
import type { Db } from '../../db/client'
import { toIls } from '../../money'
import { findPublicMenu, type PublicMenuRows } from './menu.repository'

export interface MenuSnapshot {
  body: MenuResponse
  /** Strong ETag of the serialized body. */
  etag: string
}

/** The menu changes rarely; keep the built response in memory for a short while. */
const CACHE_TTL_MS = 30_000
let cache: { snapshot: MenuSnapshot; expiresAt: number } | null = null

/** Call after any admin change to categories/items/variants/addons. */
export function invalidateMenuCache() {
  cache = null
}

const opt = (v: string | null) => v ?? undefined

export function toMenuResponse(rows: PublicMenuRows): MenuResponse {
  return {
    currency: 'ILS',
    categories: rows
      .map((c) => ({
        id: c.id,
        nameAr: c.nameAr,
        nameEn: opt(c.nameEn),
        sort: c.sort,
        items: c.items
          // An item without variants cannot be ordered; hide it rather than break the schema.
          .filter((i) => i.variants.length > 0)
          .map((i) => ({
            id: i.id,
            categoryId: i.categoryId,
            nameAr: i.nameAr,
            nameEn: opt(i.nameEn),
            description: opt(i.description),
            imageUrl: opt(i.imageUrl),
            isAvailable: i.isAvailable,
            isFeatured: i.isFeatured,
            variants: i.variants.map((v) => ({ id: v.id, label: v.label, price: toIls(v.price) })),
            addons: i.addons.map((a) => ({ id: a.id, name: a.name, price: toIls(a.price) })),
          })),
      }))
      .filter((c) => c.items.length > 0),
  }
}

export async function getPublicMenu(db: Db): Promise<MenuSnapshot> {
  const now = Date.now()
  if (cache && cache.expiresAt > now) return cache.snapshot

  // Validate against the shared contract before anything leaves the server.
  const body = MenuResponse.parse(toMenuResponse(await findPublicMenu(db)))
  const etag = `"${createHash('sha1').update(JSON.stringify(body)).digest('base64url')}"`
  const snapshot = { body, etag }
  cache = { snapshot, expiresAt: now + CACHE_TTL_MS }
  return snapshot
}
