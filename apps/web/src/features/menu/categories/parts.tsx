'use client'

import type { ItemVariant, MenuItem } from '@baladna/shared'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { ITEM_BLURBS, ITEM_ICONS } from '../menu.extras.data'
import { type IconName, MenuIcon } from '../MenuIcon'
import s from '../menu.module.css'
import type { MenuActions } from './types'

export const minPrice = (item: MenuItem) => Math.min(...item.variants.map((v) => v.price))
export const itemIcon = (item: MenuItem, fallback: IconName): IconName => ITEM_ICONS[item.nameAr] ?? fallback
export const itemBlurb = (item: MenuItem) => item.description ?? ITEM_BLURBS[item.nameAr]

/** The owner's photo of the item when there is one, else its drawn icon. Fills the icon box. */
export function ItemVisual({ item, icon }: { item: MenuItem; icon: IconName }) {
  // eslint-disable-next-line @next/next/no-img-element -- square 800px WebP, already sized by the owner's upload
  if (item.imageUrl) return <img className={s.photo} src={item.imageUrl} alt="" loading="lazy" decoding="async" />
  return <MenuIcon name={icon} />
}

export function Price({ value, className }: { value: number; className?: string }) {
  return <span className={cn(s.price, className)}>{formatPrice(value)}</span>
}

/** The item name as a button; its ::after covers the whole card, so a tap anywhere opens the sheet. */
export function Hit({ item, actions, variantId }: { item: MenuItem; actions: MenuActions; variantId?: string }) {
  return (
    <button type="button" className={s.hit} onClick={() => actions.open(item, variantId)}>
      {item.nameAr}
    </button>
  )
}

type AddProps = {
  item: MenuItem
  actions: MenuActions
  variant?: ItemVariant
  light?: boolean
  small?: boolean
}

/** Quick "+": one of the item (selected size, no add-ons) straight into the cart. */
export function AddButton({ item, actions, variant, light, small }: AddProps) {
  const label = variant && item.variants.length > 1 ? `${item.nameAr} ${variant.label}` : item.nameAr
  return (
    <button
      type="button"
      className={cn(s.add, light && s.addLight, small && s.addSm)}
      aria-label={`أضف ${label} للسلة`}
      onClick={(e) => actions.add(item, variant?.id, e.currentTarget)}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </button>
  )
}

/** Card-local size choice (pizza, cake): segmented buttons, the price and "+" follow it. */
export function useVariantPick(item: MenuItem) {
  const [id, setId] = useState(item.variants[0].id)
  const variant = item.variants.find((v) => v.id === id) ?? item.variants[0]
  return { variant, setId }
}

export function Seg({ item, value, onChange }: { item: MenuItem; value: string; onChange: (id: string) => void }) {
  return (
    <div className={s.seg} role="group" aria-label={`حجم ${item.nameAr}`}>
      {item.variants.map((v) => (
        <button key={v.id} type="button" aria-pressed={v.id === value} onClick={() => onChange(v.id)}>
          {v.label}
        </button>
      ))}
    </div>
  )
}

/** All variants priced the same = a flavour/choice list rather than sizes. */
export const isChoiceList = (item: MenuItem) =>
  item.variants.length > 1 && item.variants.every((v) => v.price === item.variants[0].price)
