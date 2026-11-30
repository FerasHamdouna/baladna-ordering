import { z } from 'zod'
import { Price } from './admin'
import { ImageUrl } from './menu'

/**
 * The landing page the owner manages from the settings (`/staff/admin` → «الصفحة الرئيسية»):
 * which sections show, the offers and the «من مطبخنا» photo strip. Public read: `GET /home`.
 */

// ── Sections ────────────────────────────────────────────────────────────────

/** Home sections the owner can hide. The hero always shows. */
export const HomeSections = z.object({
  photos: z.boolean(),
  offers: z.boolean(),
  payment: z.boolean(),
  visit: z.boolean(),
})
export type HomeSections = z.infer<typeof HomeSections>
export const HOME_SECTIONS_DEFAULT: HomeSections = { photos: true, offers: true, payment: true, visit: true }

export const HomeSectionsInput = HomeSections.partial()
export type HomeSectionsInput = z.infer<typeof HomeSectionsInput>

/** An uploaded photo, or one shipped with the web app under /images (the starting strip). */
export const HomeImageUrl = z.union([ImageUrl, z.string().regex(/^\/images\/[\w-]+(\/[\w-]+)*\.(webp|jpe?g|png)$/)])

// ── Offers ──────────────────────────────────────────────────────────────────

/** An offer as the customer sees it (only shown, unexpired ones are public). */
export const HomeOffer = z.object({
  id: z.string(),
  /** Small tag on the coupon, e.g. «عرض اليوم». */
  tag: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  price: z.number(),
  oldPrice: z.number().nullable(),
  /** ISO date-time; null = no end (no countdown). */
  endsAt: z.string().nullable(),
  /** `/menu` or `/menu?item=<id>` (opens that item). */
  href: z.string(),
  imageUrl: HomeImageUrl.nullable(),
})
export type HomeOffer = z.infer<typeof HomeOffer>

export const AdminOffer = HomeOffer.extend({
  itemId: z.string().nullable(),
  /** Name of the linked item; null when it was deleted or archived (the link falls back to /menu). */
  itemName: z.string().nullable(),
  isActive: z.boolean(),
  /** Past `endsAt`: hidden from customers by itself. */
  expired: z.boolean(),
})
export type AdminOffer = z.infer<typeof AdminOffer>

const offerFields = {
  tag: z.string().trim().min(1, 'اكتب كلمة فوق العرض، مثل «عرض اليوم»').max(20, 'الكلمة طويلة (20 حرف بالأكثر)'),
  title: z.string().trim().min(1, 'اكتب اسم العرض').max(50, 'اسم العرض طويل'),
  description: z.string().trim().max(120, 'الوصف طويل (120 حرف بالأكثر)').nullable(),
  price: Price.refine((p) => p > 0, 'حط سعر العرض'),
  oldPrice: Price.nullable(),
  endsAt: z.iso.datetime({ offset: true }).nullable(),
  /** Link to one menu item; null = the whole menu. */
  itemId: z.string().uuid().nullable(),
  imageUrl: ImageUrl.nullable(),
  isActive: z.boolean(),
}

export const OfferInput = z.object(offerFields).refine((o) => o.oldPrice === null || o.oldPrice > o.price, {
  message: 'السعر القديم لازم يكون أكبر من سعر العرض',
  path: ['oldPrice'],
})
export type OfferInput = z.infer<typeof OfferInput>

/** Any subset; the merged offer is checked again as a whole. */
export const UpdateOfferInput = z.object(offerFields).partial()
export type UpdateOfferInput = z.infer<typeof UpdateOfferInput>

// ── Kitchen photo strip ─────────────────────────────────────────────────────

export const HomePhoto = z.object({ id: z.string(), imageUrl: HomeImageUrl, alt: z.string() })
export type HomePhoto = z.infer<typeof HomePhoto>

export const HomePhotoInput = z.object({
  imageUrl: ImageUrl,
  alt: z.string().trim().max(60, 'الوصف طويل').default(''),
})
export type HomePhotoInput = z.input<typeof HomePhotoInput>

export const UpdateHomePhotoInput = z
  .object({ imageUrl: ImageUrl, alt: z.string().trim().max(60, 'الوصف طويل') })
  .partial()
export type UpdateHomePhotoInput = z.infer<typeof UpdateHomePhotoInput>

/** Fewer photos than this and the strip looks empty, so the home page leaves it out. */
export const HOME_PHOTOS_MIN = 4

// ── Payloads ────────────────────────────────────────────────────────────────

/** `GET /home`. */
export const HomeContent = z.object({
  sections: HomeSections,
  offers: z.array(HomeOffer),
  photos: z.array(HomePhoto),
})
export type HomeContent = z.infer<typeof HomeContent>

/** `GET /staff/admin/home`: every offer, hidden and expired ones too. */
export const AdminHome = z.object({
  sections: HomeSections,
  offers: z.array(AdminOffer),
  photos: z.array(HomePhoto),
})
export type AdminHome = z.infer<typeof AdminHome>
