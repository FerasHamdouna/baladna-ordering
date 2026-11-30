import { z } from 'zod'
import { ImageUrl } from './menu'
import { OrderType } from './order'
import { PaymentAccount, PaymentMethod } from './ordering'
import { StaffRole } from './staff'

/**
 * Owner settings screen (`/staff/admin`, admin role only). Every route is under `/staff/admin/*`
 * and requires an admin session. Prices are ILS numbers, as everywhere in this package.
 */

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'الوقت لازم يكون بصيغة 24 ساعة مثل 11:00')

/** Opening hours in Asia/Gaza time. `close` may be after midnight (open 11:00, close 01:00). */
export const OpeningHours = z
  .object({ open: HHMM, close: HHMM })
  .refine((h) => h.open !== h.close, { message: 'وقت الفتح والسكر لازم يختلفوا', path: ['close'] })
export type OpeningHours = z.infer<typeof OpeningHours>

export const PAYMENT_TIMEOUT_MIN = 5
export const PAYMENT_TIMEOUT_MAX = 120

/** A wallet as the owner types it in. */
export const PaymentAccountInput = z.object({
  method: PaymentMethod,
  label: z.string().trim().min(2, 'اكتب اسم الحساب').max(60),
  accountNumber: z
    .string()
    .trim()
    .min(3, 'اكتب رقم الحساب أو المحفظة')
    .max(40)
    .regex(/^[\d\s\-A-Za-z]+$/, 'رقم الحساب أرقام وحروف إنجليزية بس'),
  accountHolder: z.string().trim().min(2, 'اكتب اسم صاحب الحساب').max(80),
})
export type PaymentAccountInput = z.infer<typeof PaymentAccountInput>

/** Response of `GET /staff/admin/settings` (and of the POST). */
export const AdminSettings = z.object({
  /** In display order. A method missing here is not offered to customers. */
  paymentMethods: z.array(PaymentAccount),
  paymentTimeoutMinutes: z.number().int(),
  /** null = pickup times are not restricted. */
  openingHours: OpeningHours.nullable(),
  payLaterEnabled: z.boolean(),
  /** Launch blockers found in these settings (fake accounts...), Arabic, for the owner. */
  warnings: z.array(z.string()),
})
export type AdminSettings = z.infer<typeof AdminSettings>

/** Body of `POST /staff/admin/settings`: only the keys that are present are changed. */
export const AdminSettingsInput = z.object({
  paymentMethods: z
    .array(PaymentAccountInput)
    .min(1, 'لازم يكون في طريقة دفع وحدة على الأقل')
    .refine((a) => new Set(a.map((m) => m.method)).size === a.length, 'كل طريقة دفع مرة وحدة بس')
    .optional(),
  paymentTimeoutMinutes: z.number().int().min(PAYMENT_TIMEOUT_MIN).max(PAYMENT_TIMEOUT_MAX).optional(),
  openingHours: OpeningHours.nullable().optional(),
  payLaterEnabled: z.boolean().optional(),
})
export type AdminSettingsInput = z.infer<typeof AdminSettingsInput>

/** Placeholder text the seed puts in fake accounts; never valid for launch. */
export const FAKE_ACCOUNT_MARK = /TODO|FAKE|^0+$/i

// ── Staff ───────────────────────────────────────────────────────────────────

export const StaffPin = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, 'الرمز لازم يكون من 4 إلى 6 أرقام')
export const StaffName = z.string().trim().min(2, 'اكتب اسم الموظف').max(40)

export const AdminStaff = z.object({
  id: z.string(),
  name: z.string(),
  role: StaffRole,
  isActive: z.boolean(),
  /** Still uses one of the public dev PINs (1111 / 2222 / 9999): change it before launch. */
  publicPin: z.boolean(),
  createdAt: z.string(),
})
export type AdminStaff = z.infer<typeof AdminStaff>

/** Response of `GET /staff/admin/staff`. Active first, then by name. */
export const AdminStaffList = z.object({ staff: z.array(AdminStaff) })
export type AdminStaffList = z.infer<typeof AdminStaffList>

/** Body of `POST /staff/admin/staff`. The PIN must not be used by another active staff member. */
export const CreateStaffInput = z.object({ name: StaffName, role: StaffRole, pin: StaffPin })
export type CreateStaffInput = z.infer<typeof CreateStaffInput>

/**
 * Body of `POST /staff/admin/staff/:id`. A new PIN, a role change or deactivation ends that
 * person's open sessions at once (they sign in again).
 */
export const UpdateStaffInput = z
  .object({ name: StaffName, role: StaffRole, isActive: z.boolean(), pin: StaffPin })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'ما في تغيير')
export type UpdateStaffInput = z.infer<typeof UpdateStaffInput>

// ── Menu ────────────────────────────────────────────────────────────────────

export const Price = z.number().min(0).max(10_000).multipleOf(0.01)

export const AdminMenuItem = z.object({
  id: z.string(),
  categoryId: z.string(),
  nameAr: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  /** false = sold out today ("خلص"). */
  isAvailable: z.boolean(),
  /** Taken off the menu by the owner until shown again. */
  isHidden: z.boolean(),
  /** «الأكثر طلباً». */
  isFeatured: z.boolean(),
  variants: z.array(z.object({ id: z.string(), label: z.string(), price: z.number() })),
  addons: z.array(z.object({ id: z.string(), name: z.string(), price: z.number(), isAvailable: z.boolean() })),
  /** The printed menu and the old website disagree on this item's prices; the owner should confirm. */
  priceReview: z.object({ printed: z.string(), oldSite: z.string() }).nullable(),
})
export type AdminMenuItem = z.infer<typeof AdminMenuItem>

export const AdminCategory = z.object({
  id: z.string(),
  nameAr: z.string(),
  /** false = hidden from the customer menu. */
  isActive: z.boolean(),
  items: z.array(AdminMenuItem),
})
export type AdminCategory = z.infer<typeof AdminCategory>

/**
 * Response of `GET /staff/admin/menu`: every category and item in display order, sold-out and
 * hidden ones included. Archived ones (deleted while old orders still point at them) are left out.
 */
export const AdminMenu = z.object({ categories: z.array(AdminCategory) })
export type AdminMenu = z.infer<typeof AdminMenu>

/**
 * Body of `POST /staff/admin/menu/items/:id`: quick toggles and price edits. Variants and addons
 * must belong to the item. Any price change (or `confirmPrices: true`) clears the price-review note.
 */
export const UpdateMenuItemInput = z
  .object({
    isAvailable: z.boolean(),
    isHidden: z.boolean(),
    isFeatured: z.boolean(),
    variants: z.array(z.object({ id: z.string().uuid(), price: Price })),
    addons: z.array(z.object({ id: z.string().uuid(), price: Price.optional(), isAvailable: z.boolean().optional() })),
    confirmPrices: z.literal(true),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'ما في تغيير')
export type UpdateMenuItemInput = z.infer<typeof UpdateMenuItemInput>

const CategoryName = z.string().trim().min(1, 'اكتب اسم القسم').max(40, 'اسم القسم طويل')

/** Body of `POST /staff/admin/menu/categories`. New categories go last. */
export const CreateCategoryInput = z.object({ nameAr: CategoryName })
export type CreateCategoryInput = z.infer<typeof CreateCategoryInput>

/** Body of `POST /staff/admin/menu/categories/:id`. */
export const UpdateCategoryInput = z
  .object({ nameAr: CategoryName, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'ما في تغيير')
export type UpdateCategoryInput = z.infer<typeof UpdateCategoryInput>

/** Body of `POST /staff/admin/menu/{categories,items}/:id/move`: swap with the neighbour. */
export const MoveInput = z.object({ direction: z.enum(['up', 'down']) })
export type MoveInput = z.infer<typeof MoveInput>

/**
 * Body of `POST /staff/admin/menu/items` (create, with `categoryId`) and
 * `POST /staff/admin/menu/items/:id/save` (full edit; `categoryId` moves it).
 * A single-price item has one variant labelled SINGLE_VARIANT_LABEL. Variants/addons with an
 * `id` are updated, without one are added; the item's others are removed (a variant that old
 * orders point at is archived instead).
 */
export const MenuItemInput = z
  .object({
    categoryId: z.string().min(1).optional(),
    nameAr: z.string().trim().min(1, 'اكتب اسم الصنف').max(60, 'اسم الصنف طويل'),
    description: z.string().trim().max(300, 'الوصف طويل').nullable(),
    imageUrl: ImageUrl.nullable(),
    isFeatured: z.boolean(),
    variants: z
      .array(
        z.object({
          id: z.string().uuid().optional(),
          label: z.string().trim().min(1, 'اكتب اسم الحجم').max(20, 'اسم الحجم طويل'),
          price: Price,
        }),
      )
      .min(1, 'حط سعر واحد على الأقل')
      .max(8, 'كثير أحجام'),
    addons: z
      .array(
        z.object({
          id: z.string().uuid().optional(),
          name: z.string().trim().min(1, 'اكتب اسم الإضافة').max(40, 'اسم الإضافة طويل'),
          price: Price,
          isAvailable: z.boolean().default(true),
        }),
      )
      .max(20, 'كثير إضافات'),
  })
  .refine((v) => new Set(v.variants.map((x) => x.label)).size === v.variants.length, {
    message: 'في حجمين بنفس الاسم',
    path: ['variants'],
  })
  .refine((v) => new Set(v.addons.map((x) => x.name)).size === v.addons.length, {
    message: 'في إضافتين بنفس الاسم',
    path: ['addons'],
  })
export type MenuItemInput = z.input<typeof MenuItemInput>
export type MenuItemParsed = z.output<typeof MenuItemInput>

/** Response of `POST /staff/admin/menu/images` (multipart, one file named `image`). */
export const MenuImageUpload = z.object({ url: ImageUrl })
export type MenuImageUpload = z.infer<typeof MenuImageUpload>

/** Response of the delete routes: archived when old orders still point at it. */
export const MenuDeleteResult = z.object({ deleted: z.literal(true), archived: z.boolean() })
export type MenuDeleteResult = z.infer<typeof MenuDeleteResult>

// ── Tables & QR codes ───────────────────────────────────────────────────────

/** A dining table. Its QR code encodes `<site>/t/<qrToken>`. */
export const AdminTable = z.object({
  id: z.string(),
  number: z.number().int().positive(),
  qrToken: z.string(),
  /** Printed under the QR code; typed with the table number when the customer can't scan. */
  code: z.string(),
  isActive: z.boolean(),
})
export type AdminTable = z.infer<typeof AdminTable>

/** Response of `GET /staff/admin/tables`, by table number. */
export const AdminTableList = z.object({ tables: z.array(AdminTable) })
export type AdminTableList = z.infer<typeof AdminTableList>

/** Body of `POST /staff/admin/tables`. Without `number`, the next free number is used. */
export const CreateTableInput = z.object({ number: z.number().int().min(1).max(999).optional() })
export type CreateTableInput = z.infer<typeof CreateTableInput>

/**
 * Body of `POST /staff/admin/tables/:id`. `newQr: true` replaces the token, so the old printed
 * QR code stops working (reprint it). An inactive table's QR code does not open the menu.
 */
export const UpdateTableInput = z
  .object({ isActive: z.boolean(), newQr: z.literal(true) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'ما في تغيير')
export type UpdateTableInput = z.infer<typeof UpdateTableInput>

// ── Ratings ─────────────────────────────────────────────────────────────────

export const AdminRating = z.object({
  orderCode: z.string(),
  orderType: OrderType,
  tableNumber: z.number().int().nullable(),
  customerName: z.string().nullable(),
  stars: z.number().int().min(1).max(5),
  comment: z.string().nullable(),
  createdAt: z.string(),
})
export type AdminRating = z.infer<typeof AdminRating>

/**
 * Response of `GET /staff/admin/ratings[?stars=1..5]`, newest first (at most 200). The summary
 * (average, count per star) always covers every rating, whatever the filter.
 */
export const AdminRatings = z.object({
  average: z.number().nullable(),
  count: z.number().int(),
  byStars: z.object({ 1: z.number(), 2: z.number(), 3: z.number(), 4: z.number(), 5: z.number() }),
  ratings: z.array(AdminRating),
})
export type AdminRatings = z.infer<typeof AdminRatings>
