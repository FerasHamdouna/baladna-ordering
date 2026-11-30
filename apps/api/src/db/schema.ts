/**
 * Drizzle schema (PRD §9).
 *
 * Money: every price/total column is an INTEGER in agorot (1 ILS = 100 agorot), so sums never
 * suffer from floating point. The API converts to ILS numbers at the edge (see `money.ts`), which
 * is what the `@baladna/shared` schemas expect.
 *
 * IDs: categories use a readable slug (`shawarma`, `pizza`, ...) taken from docs/menu-data.json;
 * every other table uses a UUID.
 */
import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

// ── Enums ────────────────────────────────────────────────────────────────────
// Keep in sync with OrderType / OrderStatus in @baladna/shared (order.ts).
export const orderType = pgEnum('order_type', ['dine_in', 'pickup', 'preorder'])
export const orderStatus = pgEnum('order_status', [
  'pending_payment',
  'payment_submitted',
  'expired',
  'rejected',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'picked_up',
  'closed',
])
export const tableCallType = pgEnum('table_call_type', ['waiter', 'bill'])
export const staffRole = pgEnum('staff_role', ['cashier', 'kitchen', 'admin'])

// ── Menu ─────────────────────────────────────────────────────────────────────
export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en'),
  sort: integer('sort').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  /** Set instead of deleting when old orders still point at the category's items. Hidden everywhere. */
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  ...timestamps,
})

export const items = pgTable(
  'items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onUpdate: 'cascade' }),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en'),
    description: text('description'),
    imageUrl: text('image_url'),
    isAvailable: boolean('is_available').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    /** Owner took it off the menu for now (unlike isAvailable, which is "sold out today"). */
    isHidden: boolean('is_hidden').notNull().default(false),
    sort: integer('sort').notNull().default(0),
    /** Set instead of deleting when old orders point at the item. Hidden everywhere. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [unique('items_category_name_uq').on(t.categoryId, t.nameAr), index('items_category_idx').on(t.categoryId)],
)

export const itemVariants = pgTable(
  'item_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    /** Agorot. */
    price: integer('price').notNull(),
    sort: integer('sort').notNull().default(0),
    /** Set instead of deleting when old orders point at the variant. Hidden everywhere. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    unique('item_variants_item_label_uq').on(t.itemId, t.label),
    check('item_variants_price_ck', sql`${t.price} >= 0`),
  ],
)

export const itemAddons = pgTable(
  'item_addons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Agorot. */
    price: integer('price').notNull(),
    sort: integer('sort').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
  },
  (t) => [unique('item_addons_item_name_uq').on(t.itemId, t.name), check('item_addons_price_ck', sql`${t.price} >= 0`)],
)

// ── Tables & orders ──────────────────────────────────────────────────────────
export const tables = pgTable('tables', {
  id: uuid('id').primaryKey().defaultRandom(),
  number: integer('number').notNull().unique(),
  qrToken: text('qr_token').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
})

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Short human code shown to the customer and the cashier (`B-027`), unique per business day. */
    code: text('code').notNull(),
    /** Restaurant-local (Asia/Gaza) date the order was placed on; scopes `code`. */
    businessDate: date('business_date').notNull(),
    /** Random secret returned once to the customer; required to upload a receipt or mark "arrived". */
    accessToken: text('access_token')
      .notNull()
      .default(sql`gen_random_uuid()::text`),
    type: orderType('type').notNull(),
    tableId: uuid('table_id').references(() => tables.id),
    customerName: text('customer_name'),
    phone: text('phone'),
    pickupTime: timestamp('pickup_time', { withTimezone: true }),
    status: orderStatus('status').notNull().default('pending_payment'),
    /** Agorot. */
    total: integer('total').notNull(),
    note: text('note'),
    paymentMethod: text('payment_method'),
    paymentRef: text('payment_ref'),
    paymentSender: text('payment_sender'),
    paymentProofUrl: text('payment_proof_url'),
    rejectReason: text('reject_reason'),
    /** Staff member who confirmed or rejected the payment (audit). */
    paymentReviewedBy: uuid('payment_reviewed_by').references(() => staff.id),
    /** Dine-in "pay after eating": accepted without a transfer; paid at the end (PaidVia). */
    payLater: boolean('pay_later').notNull().default(false),
    /** 'cash' | 'bop' | 'palpay', recorded by the cashier for pay-later orders. */
    paidVia: text('paid_via'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    isDemo: boolean('is_demo').notNull().default(false),
    /** Random id the customer's browser keeps (header x-device-id): caps open orders per device. */
    deviceId: text('device_id'),
    /** Set when the cashier marks the order fake: it can no longer be paid or revived. */
    spamAt: timestamp('spam_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** pending_payment orders past this become expired (settings.payment_timeout_minutes). */
    paymentDeadline: timestamp('payment_deadline', { withTimezone: true }).notNull(),
    paymentSubmittedAt: timestamp('payment_submitted_at', { withTimezone: true }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
    preparingAt: timestamp('preparing_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    /** served (dine-in) or picked_up. */
    completedAt: timestamp('completed_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [
    unique('orders_day_code_uq').on(t.businessDate, t.code),
    index('orders_status_idx').on(t.status),
    index('orders_created_at_idx').on(t.createdAt),
    index('orders_phone_idx').on(t.phone),
    index('orders_device_idx').on(t.deviceId),
    check('orders_total_ck', sql`${t.total} >= 0`),
  ],
)

/**
 * Phones and devices the cashier blocked after a fake order («طلب وهمي»), until `until`.
 * IPs are never blocked: a whole mobile network or the restaurant Wi-Fi can share one.
 */
export const blockedClients = pgTable(
  'blocked_clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    value: text('value').notNull(),
    until: timestamp('until', { withTimezone: true }).notNull(),
    orderCode: text('order_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('blocked_clients_lookup_idx').on(t.kind, t.value),
    check('blocked_clients_kind_ck', sql`${t.kind} in ('phone', 'device')`),
  ],
)

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => itemVariants.id),
    /** Snapshots, so an old order still reads correctly after the menu changes. */
    itemNameAr: text('item_name_ar').notNull(),
    variantLabel: text('variant_label').notNull(),
    qty: integer('qty').notNull(),
    /** Agorot, snapshot of variant price + chosen addons at order time (PRD §9). */
    unitPrice: integer('unit_price').notNull(),
    /** [{ id, name, price }] — prices in agorot. */
    addonsJson: jsonb('addons_json').notNull().default([]),
    note: text('note'),
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    check('order_items_qty_ck', sql`${t.qty} > 0`),
    check('order_items_unit_price_ck', sql`${t.unitPrice} >= 0`),
  ],
)

export const tableCalls = pgTable(
  'table_calls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tableId: uuid('table_id')
      .notNull()
      .references(() => tables.id),
    type: tableCallType('type').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => staff.id),
  },
  (t) => [
    index('table_calls_open_idx').on(t.resolvedAt),
    /** At most one open call per type per table. */
    uniqueIndex('table_calls_open_uq')
      .on(t.tableId, t.type)
      .where(sql`${t.resolvedAt} is null`),
  ],
)

export const ratings = pgTable(
  'ratings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    stars: smallint('stars').notNull(),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('ratings_stars_ck', sql`${t.stars} between 1 and 5`)],
)

// ── Staff & settings ─────────────────────────────────────────────────────────
export const staff = pgTable('staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  role: staffRole('role').notNull(),
  /** `scrypt$N$r$p$salt$hash` (see modules/staff/pin.ts). PINs must be unique among active staff. */
  pinHash: text('pin_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  /** Sessions issued before this are rejected (set on logout). */
  sessionsValidAfter: timestamp('sessions_valid_after', { withTimezone: true }),
  ...timestamps,
})

/** Key/value settings: wallets, opening hours, timeouts (PRD §9). */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ── Home page (owner-managed) ────────────────────────────────────────────────
/** Offers on the landing page. Shown while `is_active` and `ends_at` (if any) is in the future. */
export const homeOffers = pgTable(
  'home_offers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tag: text('tag').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    /** Agorot. */
    price: integer('price').notNull(),
    oldPrice: integer('old_price'),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** Links the coupon to one item; null (or a deleted item) = the whole menu. */
    itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
    imageUrl: text('image_url'),
    isActive: boolean('is_active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    ...timestamps,
  },
  (t) => [check('home_offers_price_check', sql`${t.price} > 0`)],
)

/** The «من مطبخنا» strip, in `sort` order. */
export const homePhotos = pgTable('home_photos', {
  id: uuid('id').primaryKey().defaultRandom(),
  imageUrl: text('image_url').notNull(),
  alt: text('alt').notNull().default(''),
  sort: integer('sort').notNull().default(0),
  ...timestamps,
})

// ── Relations (for db.query.*) ───────────────────────────────────────────────
export const categoriesRelations = relations(categories, ({ many }) => ({ items: many(items) }))

export const itemsRelations = relations(items, ({ one, many }) => ({
  category: one(categories, { fields: [items.categoryId], references: [categories.id] }),
  variants: many(itemVariants),
  addons: many(itemAddons),
}))

export const itemVariantsRelations = relations(itemVariants, ({ one }) => ({
  item: one(items, { fields: [itemVariants.itemId], references: [items.id] }),
}))

export const itemAddonsRelations = relations(itemAddons, ({ one }) => ({
  item: one(items, { fields: [itemAddons.itemId], references: [items.id] }),
}))

export const ordersRelations = relations(orders, ({ one, many }) => ({
  table: one(tables, { fields: [orders.tableId], references: [tables.id] }),
  items: many(orderItems),
  rating: one(ratings),
}))

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  item: one(items, { fields: [orderItems.itemId], references: [items.id] }),
  variant: one(itemVariants, { fields: [orderItems.variantId], references: [itemVariants.id] }),
}))

export const ratingsRelations = relations(ratings, ({ one }) => ({
  order: one(orders, { fields: [ratings.orderId], references: [orders.id] }),
}))
