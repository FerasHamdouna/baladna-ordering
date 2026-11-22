import { Category, MenuItem, type ItemAddon, type ItemVariant } from '@baladna/shared'
import rawMenu from '../../../../../docs/menu-data.json'

export type Menu = { categories: Category[]; items: MenuItem[] }

/**
 * Wire shape of `GET /menu` (same as `MenuResponse` that apps/api is adding to @baladna/shared;
 * swap this for the shared export once it lands).
 */
const MenuPayload = Category.extend({ items: MenuItem.array() }).array()
type MenuPayload = { currency: 'ILS'; categories: Array<Category & { items: MenuItem[] }> }

/**
 * The only place the web app reads the menu from.
 *
 * TODO(api): once `GET /menu` is deployed, replace the body with:
 *   const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/menu`, { next: { revalidate: 60 } })
 *   return parseMenu(await res.json())
 * and delete `fromMenuJson` below.
 */
export async function getMenu(): Promise<Menu> {
  return parseMenu(fromMenuJson(rawMenu as unknown as RawMenu))
}

/** Validate against the shared zod schemas (fails loudly on a bad payload), then flatten for the UI. */
export function parseMenu(data: unknown): Menu {
  const categories = MenuPayload.parse((data as Partial<MenuPayload> | null)?.categories)
  return {
    categories: categories.map((c) => Category.parse(c)), // strips `items`
    items: categories.flatMap((c) => c.items),
  }
}

/* ---------------- docs/menu-data.json → shared shapes ----------------
 * What the JSON lacks (filled or derived here, should come from the DB later):
 * - ids for items, variants and addons: derived from position (`shawarma-3`, `shawarma-3-v0`), NOT stable
 *   across edits of the file.
 * - nameEn, imageUrl: absent everywhere.
 * - isAvailable ("خلص اليوم"): absent, every item is available.
 * - isFeatured ("الأكثر طلباً"): absent, every item is false.
 * - addons: none in the printed menu. As a placeholder, the menu's own sauces (صوص ثومية / بيكانتي, 5 ₪,
 *   listed under السلطات) are offered as addons on sandwiches, shawarma, crispy and meals. Confirm with
 *   the restaurant.
 * - single-price items have no variant label: they get one variant labelled "عادي".
 * - `pieces` (crispy) is folded into the description; `flavors_ar` (علبة حلويات) becomes same-price variants.
 * - `uncertain` / `description_uncertain` flags and the sharqi sub-groups (دجاج / لحوم / فخارات) have no
 *   field in the shared schema; groups are flattened, a group's note goes into each item's description.
 */

type RawVariant = { label_ar?: string; label?: string; price: number }
type RawItem = {
  name_ar: string
  price?: number
  description_ar?: string | null
  pieces?: number
  variants?: RawVariant[]
  flavors_ar?: string[]
}
type RawGroup = { name_ar: string; note_ar?: string; items: RawItem[] }
type RawCategory = { id: string; name_ar: string; items?: RawItem[]; groups?: RawGroup[] }
type RawMenu = { categories: RawCategory[] }

const SIZE_LABELS: Record<string, string> = { S: 'صغير', M: 'وسط', L: 'كبير' }
const SAUCE_CATEGORIES = new Set(['shawarma', 'shawarma_lamb', 'sandwiches', 'crispy', 'meals'])
const SAUCE_NAMES = ['صوص ثومية', 'صوص بيكانتي']

function fromMenuJson(raw: RawMenu) {
  const allRawItems = raw.categories.flatMap((c) => c.items ?? [])
  const sauces: ItemAddon[] = SAUCE_NAMES.flatMap((name, i) => {
    const found = allRawItems.find((it) => it.name_ar === name)
    return found?.price != null ? [{ id: `sauce-${i}`, name: `${name} إضافي`, price: found.price }] : []
  })

  const categories: Category[] = raw.categories.map((c, sort) => ({ id: c.id, nameAr: c.name_ar, sort }))

  const items: MenuItem[] = raw.categories.flatMap((c) => {
    const entries = [
      ...(c.items ?? []).map((item) => ({ item, note: undefined as string | undefined })),
      ...(c.groups ?? []).flatMap((g) => g.items.map((item) => ({ item, note: g.note_ar }))),
    ]
    return entries.map(({ item, note }, i) => {
      const id = `${c.id}-${i}`
      return {
        id,
        categoryId: c.id,
        nameAr: item.name_ar,
        description: describe(item, note),
        isAvailable: true,
        isFeatured: false,
        variants: toVariants(id, item),
        addons: SAUCE_CATEGORIES.has(c.id) ? sauces : [],
      }
    })
  })

  const payload: MenuPayload = {
    currency: 'ILS',
    categories: categories.map((c) => ({ ...c, items: items.filter((i) => i.categoryId === c.id) })),
  }
  return payload
}

function describe(item: RawItem, note?: string): string | undefined {
  const parts = [item.description_ar, item.pieces ? `${item.pieces} قطع` : undefined, note].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

/** Variants sorted cheapest first so the segmented control reads small → large. */
function toVariants(itemId: string, item: RawItem): ItemVariant[] {
  let list: Array<{ label: string; price: number }>
  if (item.variants?.length) {
    list = item.variants.map((v) => ({
      label: v.label_ar ?? SIZE_LABELS[v.label ?? ''] ?? v.label ?? '',
      price: v.price,
    }))
  } else if (item.flavors_ar?.length && item.price != null) {
    list = item.flavors_ar.map((label) => ({ label, price: item.price! }))
  } else {
    list = [{ label: 'عادي', price: item.price ?? 0 }]
  }
  return list
    .map((v, i) => ({ id: `${itemId}-v${i}`, label: v.label, price: v.price }))
    .sort((a, b) => a.price - b.price)
}
