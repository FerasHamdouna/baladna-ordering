import { z } from 'zod'

/** Menu shapes shared by the API and the web app (PRD §9). Prices are in ILS. */
export const ItemVariant = z.object({
  id: z.string(),
  label: z.string(), // ربع / نص / كامل، صغير / وسط / كبير
  price: z.number().nonnegative(),
})
export type ItemVariant = z.infer<typeof ItemVariant>

export const ItemAddon = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number().nonnegative(),
})
export type ItemAddon = z.infer<typeof ItemAddon>

/** Label of the one variant of a single-price item (the UI hides it). */
export const SINGLE_VARIANT_LABEL = 'عادي'

/**
 * An item photo: an absolute URL (cloud storage), or a `/media/...` path served by the API, which
 * the web app proxies on its own origin (next.config rewrites).
 */
export const ImageUrl = z.union([z.string().url(), z.string().regex(/^\/media\/[\w-]+(\/[\w-]+)*\.(webp|jpg|png)$/)])

export const MenuItem = z.object({
  id: z.string(),
  categoryId: z.string(),
  nameAr: z.string(),
  nameEn: z.string().optional(),
  description: z.string().optional(),
  imageUrl: ImageUrl.optional(),
  isAvailable: z.boolean(),
  isFeatured: z.boolean(),
  variants: z.array(ItemVariant).min(1),
  addons: z.array(ItemAddon),
})
export type MenuItem = z.infer<typeof MenuItem>

export const Category = z.object({
  id: z.string(),
  nameAr: z.string(),
  nameEn: z.string().optional(),
  sort: z.number().int(),
})
export type Category = z.infer<typeof Category>

/** A category as returned by `GET /menu`: the category plus its available items, in display order. */
export const MenuCategory = Category.extend({
  items: z.array(MenuItem),
})
export type MenuCategory = z.infer<typeof MenuCategory>

/** Response body of `GET /menu`. Prices are ILS (shekels), as plain numbers. */
export const MenuResponse = z.object({
  currency: z.literal('ILS'),
  categories: z.array(MenuCategory),
})
export type MenuResponse = z.infer<typeof MenuResponse>
