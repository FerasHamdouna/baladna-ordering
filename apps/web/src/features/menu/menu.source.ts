import { Category, MenuResponse, type ItemVariant, type MenuItem } from '@baladna/shared'
import rawMenu from '../../../../../docs/menu-data.json'

export type Menu = { categories: Category[]; items: MenuItem[] }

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

/** Validate against the shared `MenuResponse` schema (fails loudly on a bad payload), then flatten for the UI. */
export function parseMenu(data: unknown): Menu {
  const { categories } = MenuResponse.parse(data)
  return {
    categories: categories.map((c) => Category.parse(c)), // strips `items`
    items: categories.flatMap((c) => c.items),
  }
}

/* ---------------- docs/menu-data.json → shared shapes ----------------
 * What the JSON lacks (filled or derived here, should come from the DB later):
 * - ids for items and variants: derived from position (`shawarma-3`, `shawarma-3-v0`), NOT stable
 *   across edits of the file.
 * - nameEn, imageUrl: absent everywhere.
 * - isAvailable ("خلص اليوم"): absent, every item is available.
 * - isFeatured ("الأكثر طلباً"): absent, every item is false.
 * - addons: none in the printed menu, so none here. The item sheet shows clearly marked sample
 *   add-ons (menu.extras.data.ts) until the restaurant gives real ones.
 * - single-price items have no variant label: they get one variant labelled "عادي".
 * - variants keep the printed order (كبير / وسط / صغير, دجاجة / نصف / ربع, S / M).
 * - `flavors_ar` (علبة حلويات) becomes same-price variants, so the chosen flavour reaches the order.
 * - `pieces` (crispy), the sharqi sub-groups (دجاج / لحوم / فخارات) and their notes have no field in
 *   the shared schema: groups are flattened here and the UI takes those extras from menu.extras.data.ts.
 */

type RawVariant = { label_ar?: string; label?: string; price: number }
type RawItem = {
  name_ar: string
  price?: number
  description_ar?: string | null
  variants?: RawVariant[]
  flavors_ar?: string[]
}
type RawGroup = { name_ar: string; items: RawItem[] }
type RawCategory = { id: string; name_ar: string; items?: RawItem[]; groups?: RawGroup[] }
type RawMenu = { categories: RawCategory[] }

const SIZE_LABELS: Record<string, string> = { S: 'صغير', M: 'وسط', L: 'كبير' }

function fromMenuJson(raw: RawMenu): MenuResponse {
  return {
    currency: 'ILS',
    categories: raw.categories.map((c, sort) => {
      const entries = [...(c.items ?? []), ...(c.groups ?? []).flatMap((g) => g.items)]
      const items: MenuItem[] = entries.map((item, i) => {
        const id = `${c.id}-${i}`
        return {
          id,
          categoryId: c.id,
          nameAr: item.name_ar,
          description: item.description_ar ?? undefined,
          isAvailable: true,
          isFeatured: false,
          variants: toVariants(id, item),
          addons: [],
        }
      })
      return { id: c.id, nameAr: c.name_ar, sort, items }
    }),
  }
}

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
  return list.map((v, i) => ({ id: `${itemId}-v${i}`, label: v.label, price: v.price }))
}
