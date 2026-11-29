import type { Category, MenuItem } from '@baladna/shared'
import type { CategoryMeta } from '../menu.data'

export type MenuActions = {
  /** Open the item sheet, optionally with a size preselected (the one chosen on the card). */
  open: (item: MenuItem, variantId?: string) => void
  /** Quick add one of this item, no add-ons. Without a variant on a multi-size item it opens the sheet. */
  /** `from`: the tapped button, where the fly-to-cart animation starts. */
  add: (item: MenuItem, variantId?: string, from?: Element | null) => void
}

export type CategoryBodyProps = {
  category: Category
  meta: CategoryMeta
  /** The category's items, already filtered by the search. Never empty. */
  items: MenuItem[]
  /** True while the search box filters the menu. */
  searching: boolean
  actions: MenuActions
}

/** Section tone = background treatment from the prototype. */
export type SectionTone = 'plain' | 'lamb' | 'crispy' | 'sharqi' | 'grills' | 'salads' | 'cake'
