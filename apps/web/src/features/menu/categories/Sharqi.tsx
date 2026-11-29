'use client'

import type { ItemVariant, MenuItem } from '@baladna/shared'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { SHARQI_GROUPS, type SharqiGroup } from '../menu.extras.data'
import { MenuIcon } from '../MenuIcon'
import s from '../menu.module.css'
import { Hit, itemBlurb } from './parts'
import type { CategoryBodyProps, MenuActions } from './types'

type Group = SharqiGroup & { list: MenuItem[] }

/** ⑥ الشرقي: tabs دجاج / لحوم / فخارات, one card per dish with full-width size chips that quick-add. */
export function SharqiBody({ items, actions, searching }: CategoryBodyProps) {
  const groups = useMemo<Group[]>(() => {
    const known = new Set(SHARQI_GROUPS.flatMap((g) => g.items))
    const other = items.filter((i) => !known.has(i.nameAr))
    const list: Group[] = SHARQI_GROUPS.map((g) => ({ ...g, list: items.filter((i) => g.items.includes(i.nameAr)) }))
    if (other.length) {
      if (list.length) list[list.length - 1].list.push(...other)
      else list.push({ tab: '', dish: 'plate', items: [], list: other })
    }
    return list.filter((g) => g.list.length)
  }, [items])

  const [tab, setTab] = useState(groups[0]?.tab)
  const current = groups.find((g) => g.tab === tab) ?? groups[0]
  if (!current) return null

  // While searching, every match must be visible: groups are stacked with their names, no tabs.
  if (searching) {
    return (
      <div className={s.menuList}>
        {groups.map((g) => (
          <div key={g.tab} className={s.group}>
            {g.tab && <h3>{g.tab}</h3>}
            <GroupCards group={g} actions={actions} nested />
          </div>
        ))}
      </div>
    )
  }

  return (
    <>
      {groups.length > 1 && (
        <div className={cn(s.seg, s.shTabs)} role="group" aria-label="نوع الأكلة">
          {groups.map((g) => (
            <button key={g.tab} type="button" aria-pressed={g === current} onClick={() => setTab(g.tab)}>
              {g.tab}
            </button>
          ))}
        </div>
      )}
      <GroupCards group={current} actions={actions} />
    </>
  )
}

function GroupCards({ group, actions, nested }: { group: Group; actions: MenuActions; nested?: boolean }) {
  const Name = nested ? 'h4' : 'h3'
  return (
    <>
      {group.note && <p className={s.reco}>{group.note}</p>}
      <div className={s.shCards}>
        {group.list.map((item) => {
          const desc = itemBlurb(item)
          return (
            <article key={item.id} className={cn(s.card, s.shCard)}>
              <div className={s.head}>
                <span className={s.dish}>
                  <MenuIcon name={group.dish} />
                </span>
                <Name>
                  <Hit item={item} actions={actions} />
                  {desc && <small>{desc}</small>}
                </Name>
              </div>
              <div className={s.sizes}>
                {item.variants.map((v) => (
                  <SizeChip key={v.id} item={item} variant={v} actions={actions} />
                ))}
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}

function SizeChip({ item, variant, actions }: { item: MenuItem; variant: ItemVariant; actions: MenuActions }) {
  const [added, setAdded] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <button
      type="button"
      className={cn(s.size, added && s.sizeAdded)}
      aria-label={`أضف ${item.nameAr} ${variant.label} ${formatPrice(variant.price)} للسلة`}
      onClick={(e) => {
        actions.add(item, variant.id, e.currentTarget)
        setAdded(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setAdded(false), 600)
      }}
    >
      <span>{variant.label}</span>
      <b>{formatPrice(variant.price)}</b>
    </button>
  )
}
