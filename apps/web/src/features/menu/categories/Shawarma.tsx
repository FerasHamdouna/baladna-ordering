'use client'

import type { MenuItem } from '@baladna/shared'
import { cn } from '@/lib/cn'
import { ITEM_TAGS, SHAWARMA } from '../menu.extras.data'
import s from '../menu.module.css'
import { AddButton, Hit, itemBlurb, minPrice, Price } from './parts'
import { SpitArt } from './SpitArt'
import type { CategoryBodyProps, MenuActions } from './types'

/** ① الشاورما: the orange star card beside the printed-menu list (groups, dotted leaders, price capsules). */
export function ShawarmaBody({ items, actions }: CategoryBodyProps) {
  const star = items.find((i) => i.nameAr === SHAWARMA.star.name)
  const rest = items.filter((i) => i !== star)
  const known = new Set(SHAWARMA.groups.flatMap((g) => g.items))
  const groups = SHAWARMA.groups.map((g) => ({ title: g.title, items: rest.filter((i) => g.items.includes(i.nameAr)) }))
  const other = rest.filter((i) => !known.has(i.nameAr))
  if (other.length) groups.push({ title: SHAWARMA.otherGroup, items: other })

  const list = (
    <div className={s.menuList}>
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <div key={g.title} className={s.group}>
            <h3>{g.title}</h3>
            {g.items.map((item) => (
              <MenuLine key={item.id} item={item} actions={actions} />
            ))}
          </div>
        ))}
    </div>
  )
  if (!star) return list

  return (
    <div className={s.shawGrid}>
      <article className={cn(s.card, s.star)}>
        <span className={s.badge}>{SHAWARMA.star.badge}</span>
        <span className={s.sticker} style={{ '--r': '8deg' } as React.CSSProperties} aria-hidden="true">
          {SHAWARMA.star.sticker}
        </span>
        <div className={s.art}>
          <SpitArt />
        </div>
        <h3>
          <Hit item={star} actions={actions} />
        </h3>
        {itemBlurb(star) && <p>{itemBlurb(star)}</p>}
        <div className={s.row}>
          <Price value={minPrice(star)} />
          <AddButton item={star} actions={actions} light />
        </div>
      </article>
      {list}
    </div>
  )
}

/** A printed-menu line: name, optional tag, dotted leader, price capsule, "+". Also used by السلطات. */
export function MenuLine({
  item,
  actions,
  capsule = true,
}: {
  item: MenuItem
  actions: MenuActions
  capsule?: boolean
}) {
  const tag = ITEM_TAGS[item.nameAr]
  const price = <Price value={minPrice(item)} />
  return (
    <div className={s.line}>
      <span className={s.nm}>
        <Hit item={item} actions={actions} />
      </span>
      {tag && <span className={s.tag}>{tag}</span>}
      <span className={s.dots} aria-hidden="true" />
      {capsule ? <span className={s.cap}>{price}</span> : price}
      <AddButton item={item} actions={actions} small />
    </div>
  )
}
