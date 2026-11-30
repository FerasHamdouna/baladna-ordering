/**
 * Seeds the menu from docs/menu-data.json (npm run db:seed -w @baladna/api).
 *
 * Idempotent: categories upsert on id, items on (category_id, name_ar), variants on
 * (item_id, label). Running it again updates prices/names in place and never duplicates rows.
 * Nothing is deleted, so variants already referenced by orders stay valid.
 *
 * Arabic names are copied exactly as transcribed. An item with a single `price` becomes one
 * variant labelled SINGLE_VARIANT_LABEL. Anything uncertain or not representable is printed.
 */
import { readFileSync } from 'node:fs'
import { SINGLE_VARIANT_LABEL } from '@baladna/shared'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { toAgorot } from '../money'
import { db, sql } from './client'
import { categories, items, itemVariants, settings } from './schema'


const menuFile = fileURLToPath(new URL('../../../../docs/menu-data.json', import.meta.url))

// Only the fields the seed reads; extra keys in the JSON are allowed and reported below.
const RawVariant = z.object({ label_ar: z.string().optional(), label: z.string().optional(), price: z.number() })
const RawItem = z.looseObject({
  name_ar: z.string().min(1),
  price: z.number().optional(),
  variants: z.array(RawVariant).optional(),
  description_ar: z.string().nullable().optional(),
  uncertain: z.boolean().optional(),
  uncertain_reason: z.string().optional(),
  description_uncertain: z.boolean().optional(),
})
type RawItem = z.infer<typeof RawItem>
const RawGroup = z.looseObject({ name_ar: z.string(), items: z.array(RawItem) })
const RawCategory = z.looseObject({
  id: z.string().min(1),
  name_ar: z.string().min(1),
  name_en: z.string().optional(),
  items: z.array(RawItem).optional(),
  groups: z.array(RawGroup).optional(),
  footnote_ar: z.string().optional(),
  footnote_uncertain: z.boolean().optional(),
  note: z.string().optional(),
})
const RawMenu = z.looseObject({
  categories: z.array(RawCategory),
  discrepancies_vs_old_site: z.array(z.record(z.string(), z.string())).optional(),
})

const KNOWN_ITEM_KEYS = new Set([
  'name_ar',
  'price',
  'variants',
  'description_ar',
  'uncertain',
  'uncertain_reason',
  'description_uncertain',
])

const notes: string[] = []
const skipped: string[] = []

function variantsOf(item: RawItem, where: string): { label: string; price: number }[] | null {
  if (item.variants?.length) {
    return item.variants.map((v) => ({
      label: v.label_ar ?? v.label ?? SINGLE_VARIANT_LABEL,
      price: toAgorot(v.price),
    }))
  }
  if (item.price !== undefined) return [{ label: SINGLE_VARIANT_LABEL, price: toAgorot(item.price) }]
  skipped.push(`${where} «${item.name_ar}»: no price and no variants`)
  return null
}

function reportItem(item: RawItem, where: string) {
  const label = `${where} «${item.name_ar}»`
  if (item.uncertain)
    notes.push(`${label}: name/price uncertain${item.uncertain_reason ? ` (${item.uncertain_reason})` : ''}`)
  if (item.description_uncertain) notes.push(`${label}: description unreadable, left empty`)
  for (const key of Object.keys(item)) {
    if (!KNOWN_ITEM_KEYS.has(key)) {
      notes.push(`${label}: field "${key}" = ${JSON.stringify(item[key])} not stored (no column for it yet)`)
    }
  }
}

/** First-time category order: the one the customer menu was designed with, then the file's order. */
const DISPLAY_ORDER = ['shawarma', 'shawarma_lamb', 'sandwiches', 'crispy', 'meals', 'sharqi', 'grills', 'pizza', 'salads', 'cake', 'drinks']
function categorySort(id: string, index: number) {
  const i = DISPLAY_ORDER.indexOf(id)
  return (i === -1 ? DISPLAY_ORDER.length + index : i) * 10
}

async function main() {
  const menu = RawMenu.parse(JSON.parse(readFileSync(menuFile, 'utf8')))
  let itemCount = 0
  let variantCount = 0

  await db.transaction(async (tx) => {
    for (const [ci, cat] of menu.categories.entries()) {
      await tx
        .insert(categories)
        .values({ id: cat.id, nameAr: cat.name_ar, nameEn: cat.name_en ?? null, sort: categorySort(cat.id, ci) })
        // The owner orders categories from the settings; a re-seed keeps that order.
        .onConflictDoUpdate({ target: categories.id, set: { nameAr: cat.name_ar, nameEn: cat.name_en ?? null } })

      if (cat.footnote_ar)
        notes.push(`[${cat.id}] footnote not stored${cat.footnote_uncertain ? ' (uncertain)' : ''}: ${cat.footnote_ar}`)
      if (cat.note) notes.push(`[${cat.id}] note: ${cat.note}`)

      // Groups (الشرقي) are flattened into the category, keeping their order.
      const flat: { item: RawItem; where: string }[] = (cat.items ?? []).map((item) => ({ item, where: `[${cat.id}]` }))
      for (const group of cat.groups ?? []) {
        notes.push(`[${cat.id}] group «${group.name_ar}» flattened into the category (${group.items.length} items)`)
        for (const item of group.items) flat.push({ item, where: `[${cat.id} / ${group.name_ar}]` })
      }

      for (const [ii, { item, where }] of flat.entries()) {
        reportItem(item, where)
        const variants = variantsOf(item, where)
        if (!variants) continue

        const values = {
          categoryId: cat.id,
          nameAr: item.name_ar,
          description: item.description_ar ?? null,
          sort: ii * 10,
        }
        const [row] = await tx
          .insert(items)
          .values(values)
          .onConflictDoUpdate({ target: [items.categoryId, items.nameAr], set: values })
          .returning({ id: items.id })
        itemCount++

        for (const [vi, v] of variants.entries()) {
          await tx
            .insert(itemVariants)
            .values({ itemId: row!.id, label: v.label, price: v.price, sort: vi * 10 })
            .onConflictDoUpdate({
              target: [itemVariants.itemId, itemVariants.label],
              set: { price: v.price, sort: vi * 10 },
            })
          variantCount++
        }
      }
    }
  })

  // The owner confirms these on /staff/admin; written once so a re-seed does not undo a confirmation.
  const review = (menu.discrepancies_vs_old_site ?? [])
    .filter((d) => d.item)
    .map((d) => ({ item: d.item!, printed: d.printed ?? '', oldSite: d.old_site ?? '' }))
  await db.insert(settings).values({ key: 'menu_price_review', value: review }).onConflictDoNothing()

  for (const d of menu.discrepancies_vs_old_site ?? []) {
    notes.push(
      d.item ? `price discrepancy «${d.item}»: printed ${d.printed} (used) vs old site ${d.old_site}` : `${d.note}`,
    )
  }

  console.log(`seeded ${menu.categories.length} categories, ${itemCount} items, ${variantCount} variants`)
  if (skipped.length) console.log(`\nskipped (${skipped.length}):\n${skipped.map((s) => `  - ${s}`).join('\n')}`)
  if (notes.length) console.log(`\nto review (${notes.length}):\n${notes.map((s) => `  - ${s}`).join('\n')}`)
}

try {
  await main()
} finally {
  await sql.end()
}
