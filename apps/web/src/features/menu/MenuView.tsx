'use client'

import type { Category, MenuItem } from '@baladna/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BrandLabel } from '@/components/ui/BrandLabel'
import { CartBar } from '@/features/cart/CartBar'
import { cart } from '@/features/cart/cart.store'
import { CategoryTabs, sectionId } from './CategoryTabs'
import { ItemSheet } from './ItemSheet'
import { MENU_COPY } from './menu.data'
import { MenuItemCard } from './MenuItemCard'

type Props = { categories: Category[]; items: MenuItem[] }

export function MenuView({ categories, items }: Props) {
  const sections = useMemo(
    () =>
      [...categories]
        .sort((a, b) => a.sort - b.sort)
        .map((c) => ({ category: c, items: items.filter((i) => i.categoryId === c.id) }))
        .filter((s) => s.items.length > 0),
    [categories, items],
  )
  const visibleCategories = useMemo(() => sections.map((s) => s.category), [sections])

  const [activeId, setActiveId] = useState(visibleCategories[0]?.id ?? '')
  const [openItem, setOpenItem] = useState<MenuItem | null>(null)
  const tabsRef = useRef<HTMLElement>(null)
  /** While a tab-triggered scroll runs, the spy must not fight the clicked tab. */
  const lockUntil = useRef(0)

  useScrollSpy(visibleCategories, tabsRef, lockUntil, setActiveId)

  const selectCategory = useCallback((id: string) => {
    const el = document.getElementById(sectionId(id))
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    lockUntil.current = performance.now() + (reduce ? 100 : 900)
    setActiveId(id)
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    // Move keyboard focus to the section so the next Tab lands on its first card.
    el.focus({ preventScroll: true })
  }, [])

  const quickAdd = useCallback((item: MenuItem) => {
    if (item.variants.length > 1 || item.addons.length > 0) return setOpenItem(item)
    const v = item.variants[0]
    cart.add({
      itemId: item.id,
      nameAr: item.nameAr,
      variantId: v.id,
      variantLabel: '',
      unitPrice: v.price,
      addons: [],
      note: '',
      qty: 1,
    })
  }, [])

  return (
    <div className="pb-28 md:pb-16">
      <header className="mx-auto grid max-w-[1320px] justify-items-center gap-3 px-4 pt-2 pb-5 text-center md:justify-items-start md:px-[clamp(16px,4vw,56px)] md:pt-6 md:text-start">
        <BrandLabel>{MENU_COPY.label}</BrandLabel>
        <h1 className="font-display text-[clamp(34px,5vw,60px)] leading-[1.1] text-brown">{MENU_COPY.title}</h1>
        <p className="max-w-[46ch] text-[15px] leading-relaxed font-medium text-muted md:text-[17px]">
          {MENU_COPY.intro}
        </p>
      </header>

      <CategoryTabs ref={tabsRef} categories={visibleCategories} activeId={activeId} onSelect={selectCategory} />

      <div className="mx-auto grid max-w-[1320px] gap-10 px-4 pt-6 md:px-[clamp(16px,4vw,56px)] md:pt-8">
        {sections.map(({ category, items: list }) => (
          <section
            key={category.id}
            id={sectionId(category.id)}
            aria-labelledby={`${sectionId(category.id)}-title`}
            tabIndex={-1}
            className="scroll-mt-[76px] outline-none"
          >
            <h2 id={`${sectionId(category.id)}-title`} className="mb-4 flex items-end gap-3">
              <BrandLabel size="lg">{category.nameAr}</BrandLabel>
              <span className="pb-3 text-sm font-bold text-muted">{list.length} أصناف</span>
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
              {list.map((item) => (
                <li key={item.id}>
                  <MenuItemCard item={item} onOpen={setOpenItem} onQuickAdd={quickAdd} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <ItemSheet item={openItem} onClose={() => setOpenItem(null)} />
      <CartBar />
    </div>
  )
}

/** Active category = the last section whose top has passed under the sticky tabs. */
function useScrollSpy(
  categories: Category[],
  tabsRef: React.RefObject<HTMLElement | null>,
  lockUntil: React.RefObject<number>,
  setActive: (id: string) => void,
) {
  useEffect(() => {
    if (!categories.length) return
    let frame = 0
    const update = () => {
      frame = 0
      if (performance.now() < lockUntil.current) return
      const line = (tabsRef.current?.getBoundingClientRect().bottom ?? 0) + 24
      let current = categories[0].id
      for (const c of categories) {
        const el = document.getElementById(sectionId(c.id))
        if (el && el.getBoundingClientRect().top <= line) current = c.id
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      if (atBottom) current = categories[categories.length - 1].id
      setActive(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    update()
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [categories, tabsRef, lockUntil, setActive])
}
