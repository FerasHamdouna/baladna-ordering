import type { CreateOrderItemInput, MenuItem, MenuResponse } from '@baladna/shared'
import type { CartLine } from '@/features/cart/cart.store'

/**
 * Turns cart lines into `POST /orders` lines (ids only; the server prices everything).
 *
 * `/menu` normally comes from `GET /menu`, so cart ids are the API's UUIDs and pass straight through.
 * When the API was down the page fell back to docs/menu-data.json with position-based ids (`shawarma-3`,
 * `shawarma-3-v0`) and sample add-ons, so lines are matched to the API's menu by category + Arabic
 * name, variant label and add-on name.
 *
 * What cannot be matched exactly is kept for the kitchen instead of being dropped silently:
 * - a variant the DB doesn't have (e.g. a sweets flavour) on a single-variant item → that variant,
 *   with the label in the line note;
 * - a sample add-on that isn't in the DB → its name in the line note (not charged).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The web menu shows S/M/L as Arabic sizes; the API seed keeps the printed letters. */
const SIZE_ALIASES: Record<string, string> = { صغير: 'S', وسط: 'M', كبير: 'L' }
const NOTE_MAX = 200

export type ResolvedCart =
  { ok: true; items: CreateOrderItemInput[]; names: string[]; notCharged: string[] } | { ok: false; missing: string[] }

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

export function resolveCart(lines: CartLine[], menu: MenuResponse | null): ResolvedCart {
  const items: CreateOrderItemInput[] = []
  /** Display name per entry of `items`, to explain an API error that points at `details.index`. */
  const names: string[] = []
  const missing: string[] = []
  const notCharged: string[] = []
  const all: MenuItem[] = menu?.categories.flatMap((c) => c.items) ?? []

  for (const line of lines) {
    const noteParts = line.note ? [line.note] : []

    if (UUID.test(line.itemId) && UUID.test(line.variantId)) {
      // Real add-ons have UUIDs; the item sheet's sample add-ons don't: those go to the kitchen
      // in the note, uncharged, like below.
      const real = line.addons.filter((a) => UUID.test(a.id))
      for (const a of line.addons) {
        if (UUID.test(a.id)) continue
        noteParts.push(`+ ${a.name}`)
        notCharged.push(a.name)
      }
      const note = noteParts.join(' · ').slice(0, NOTE_MAX)
      pushSplit(items, names, line.nameAr, {
        itemId: line.itemId,
        variantId: line.variantId,
        qty: line.qty,
        addonIds: real.map((a) => a.id),
        note: note || undefined,
      })
      continue
    }

    const categoryId = line.itemId.replace(/-\d+$/, '')
    const name = norm(line.nameAr)
    const item =
      all.find((i) => i.categoryId === categoryId && norm(i.nameAr) === name) ??
      all.find((i) => norm(i.nameAr) === name)
    if (!item || !item.isAvailable) {
      missing.push(line.nameAr)
      continue
    }

    const label = norm(line.variantLabel)
    let variant = item.variants.find((v) => norm(v.label) === label || v.label === SIZE_ALIASES[label])
    if (!variant && item.variants.length === 1) {
      variant = item.variants[0]
      if (label && label !== 'عادي') noteParts.unshift(label)
    }
    if (!variant) {
      missing.push(`${line.nameAr} (${line.variantLabel})`)
      continue
    }

    const addonIds: string[] = []
    for (const a of line.addons) {
      const match = item.addons.find((x) => norm(x.name) === norm(a.name))
      if (match) addonIds.push(match.id)
      else {
        noteParts.push(`+ ${a.name}`)
        notCharged.push(a.name)
      }
    }

    const note = noteParts.join(' · ').slice(0, NOTE_MAX)
    pushSplit(items, names, line.nameAr, {
      itemId: item.id,
      variantId: variant.id,
      qty: line.qty,
      addonIds,
      note: note || undefined,
    })
  }

  return missing.length ? { ok: false, missing } : { ok: true, items, names, notCharged: [...new Set(notCharged)] }
}

/** The API takes at most 20 of one line; the cart allows more, so a big line goes as several. */
const LINE_MAX = 20
function pushSplit(out: CreateOrderItemInput[], names: string[], name: string, line: CreateOrderItemInput) {
  for (let left = line.qty; left > 0; left -= LINE_MAX) {
    out.push({ ...line, qty: Math.min(LINE_MAX, left) })
    names.push(name)
  }
}
