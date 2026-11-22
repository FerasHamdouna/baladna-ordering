'use client'

import { forwardRef, useEffect, useRef } from 'react'
import { MENU_COPY } from './menu.data'
import { MenuIcon, type IconName } from './MenuIcon'
import s from './menu.module.css'

export type TabEntry = { id: string; label: string; icon: IconName }

type Props = {
  tabs: TabEntry[]
  activeId: string
  onSelect: (id: string) => void
}

export const sectionId = (categoryId: string) => `cat-${categoryId}`

/**
 * Sticky category pills with icons. The active pill is centred by scrolling ONLY the strip sideways
 * (`scrollTo({ left })`). Never scrollIntoView here: it also scrolls the page vertically and fights
 * the user's finger (the prototype got stuck at the second section that way).
 */
export const CategoryTabs = forwardRef<HTMLElement, Props>(function CategoryTabs({ tabs, activeId, onSelect }, ref) {
  const strip = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const list = strip.current
    const el = list?.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
    if (!list || !el) return
    // Rect maths gives the same answer in LTR and RTL scroll coordinates.
    const a = el.getBoundingClientRect()
    const b = list.getBoundingClientRect()
    const left = list.scrollLeft + (a.left + a.width / 2 - (b.left + b.width / 2))
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' })
  }, [activeId])

  return (
    <nav ref={ref} aria-label={MENU_COPY.tabsLabel} className={s.tabs}>
      <ul ref={strip} className={s.wrap}>
        {tabs.map((t) => (
          <li key={t.id}>
            <a
              href={`#${sectionId(t.id)}`}
              data-id={t.id}
              className={s.tab}
              aria-current={t.id === activeId ? 'true' : undefined}
              onClick={(e) => {
                e.preventDefault()
                onSelect(t.id)
              }}
            >
              <MenuIcon name={t.icon} />
              {t.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
})
