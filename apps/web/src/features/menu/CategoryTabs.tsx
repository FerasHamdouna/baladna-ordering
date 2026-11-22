'use client'

import type { Category } from '@baladna/shared'
import { forwardRef, useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { MENU_COPY } from './menu.data'
import styles from './menu.module.css'

type Props = {
  categories: Category[]
  activeId: string
  onSelect: (id: string) => void
}

export const sectionId = (categoryId: string) => `cat-${categoryId}`

/** Sticky orange pills. The active one is kept in view inside the scroller. */
export const CategoryTabs = forwardRef<HTMLElement, Props>(function CategoryTabs(
  { categories, activeId, onSelect },
  ref,
) {
  const scroller = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const list = scroller.current
    const el = list?.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
    if (!list || !el) return
    // Centre the active pill; rect maths works in both LTR and RTL scroll coordinates.
    const a = el.getBoundingClientRect()
    const b = list.getBoundingClientRect()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), behavior: reduce ? 'auto' : 'smooth' })
  }, [activeId])

  return (
    <nav
      ref={ref}
      aria-label={MENU_COPY.tabsLabel}
      className="sticky top-0 z-20 border-b border-line/70 bg-cream/95 backdrop-blur supports-[backdrop-filter]:bg-cream/85"
    >
      <ul
        ref={scroller}
        className={cn(
          styles.tabs,
          'mx-auto flex max-w-[1320px] gap-2 overflow-x-auto px-4 py-3 md:px-[clamp(16px,4vw,56px)]',
        )}
      >
        {categories.map((c) => {
          const active = c.id === activeId
          return (
            <li key={c.id} className="shrink-0">
              <a
                href={`#${sectionId(c.id)}`}
                data-id={c.id}
                aria-current={active ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  onSelect(c.id)
                }}
                className={cn(
                  'flex min-h-11 items-center rounded-full px-[18px] text-[15px] font-extrabold whitespace-nowrap transition-colors duration-200',
                  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown',
                  active
                    ? 'bg-orange-600 text-white shadow-[var(--shadow-brand)]'
                    : 'border-[1.5px] border-line bg-white text-brown hover:border-orange-600 hover:text-orange-600',
                )}
              >
                {c.nameAr}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
})
