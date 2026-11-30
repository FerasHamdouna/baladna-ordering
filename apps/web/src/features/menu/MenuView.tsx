'use client'

import type { Category, MenuItem } from '@baladna/shared'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CartBar } from '@/features/cart/CartBar'
import { flyToCart } from '@/features/cart/flyToCart'
import { cart } from '@/features/cart/cart.store'
import { cn } from '@/lib/cn'
import { rendererFor } from './categories/registry'
import type { MenuActions, SectionTone } from './categories/types'
import { CategoryTabs, sectionId, type TabEntry } from './CategoryTabs'
import { ItemSheet, type SheetTarget } from './ItemSheet'
import { CATEGORY_META, DEFAULT_META, MENU_COPY, type CategoryMeta, type StickerTone } from './menu.data'
import { MenuIcon } from './MenuIcon'
import s from './menu.module.css'
import { matchesQuery } from './search'

type Props = { categories: Category[]; items: MenuItem[] }

type Section = { category: Category; meta: CategoryMeta; title: string; items: MenuItem[] }

const TONE_CLASS: Record<SectionTone, string | undefined> = {
  plain: undefined,
  lamb: s.toneLamb,
  crispy: s.toneCrispy,
  sharqi: s.toneSharqi,
  grills: s.toneGrills,
  salads: s.toneSalads,
  cake: s.toneCake,
}
const STICKER_CLASS: Record<StickerTone, string | undefined> = {
  peach: undefined,
  white: s.stickerWhite,
  orange: s.stickerOrange,
}

/** The owner orders categories in the settings; the API's `sort` is that order. */
function orderCategories(categories: Category[]) {
  return [...categories].sort((a, b) => a.sort - b.sort)
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function MenuView({ categories, items }: Props) {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const searching = deferredQuery.trim() !== ''

  const sections = useMemo<Section[]>(
    () =>
      orderCategories(categories)
        .map((category) => {
          const meta = CATEGORY_META[category.id] ?? DEFAULT_META
          return {
            category,
            meta,
            title: meta.title ?? category.nameAr,
            items: items.filter((i) => i.categoryId === category.id && matchesQuery(i.nameAr, deferredQuery)),
          }
        })
        .filter((sec) => sec.items.length > 0),
    [categories, items, deferredQuery],
  )
  const tabs = useMemo<TabEntry[]>(
    () =>
      sections.map((sec) => ({ id: sec.category.id, label: sec.meta.tab ?? sec.category.nameAr, icon: sec.meta.icon })),
    [sections],
  )

  const [activeId, setActiveId] = useState('')
  const [sheet, setSheet] = useState<SheetTarget | null>(null)
  const tabsRef = useRef<HTMLElement>(null)
  /** While a tab-triggered scroll runs, the spy must not fight the clicked tab. */
  const lockUntil = useRef(0)

  useScrollSpy(tabs, tabsRef, lockUntil, setActiveId)

  const selectCategory = useCallback((id: string) => {
    const el = document.getElementById(sectionId(id))
    if (!el) return
    const smooth = !reducedMotion()
    const offset = tabsRef.current?.offsetHeight ?? 0
    const top = el.getBoundingClientRect().top + window.scrollY - offset + 1
    lockUntil.current = performance.now() + (smooth ? 1200 : 100)
    setActiveId(id)
    window.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' })
    // Move keyboard focus to the section so the next Tab lands on its first item.
    el.focus({ preventScroll: true })
  }, [])

  const actions = useMemo<MenuActions>(() => {
    const open: MenuActions['open'] = (item, variantId) => {
      const meta = CATEGORY_META[item.categoryId] ?? DEFAULT_META
      const category = categories.find((c) => c.id === item.categoryId)
      setSheet({ item, variantId, categoryName: meta.title ?? category?.nameAr ?? '', categoryIcon: meta.icon })
    }
    const add: MenuActions['add'] = (item, variantId, from) => {
      const multi = item.variants.length > 1
      if (multi && !variantId) return open(item)
      const v = item.variants.find((x) => x.id === variantId) ?? item.variants[0]
      cart.add({
        itemId: item.id,
        nameAr: item.nameAr,
        variantId: v.id,
        variantLabel: multi ? v.label : '',
        unitPrice: v.price,
        addons: [],
        note: '',
        qty: 1,
      })
      flyToCart(from)
    }
    return { open, add }
  }, [categories])

  // `/menu?item=<id>` (a home-page offer) opens that item's sheet once, then drops the parameter.
  useEffect(() => {
    const url = new URL(window.location.href)
    const id = url.searchParams.get('item')
    if (!id) return
    url.searchParams.delete('item')
    history.replaceState(history.state, '', url)
    const item = items.find((i) => i.id === id)
    if (item) actions.open(item)
    // Only on arrival; later menu refreshes must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={s.page}>
      <header className={cn(s.top, s.wrap)}>
        <span className={s.label}>{MENU_COPY.label}</span>
        <h1>{MENU_COPY.title}</h1>
        <p>{MENU_COPY.intro}</p>
        <label className={s.search}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2.2" />
            <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={MENU_COPY.searchPlaceholder}
            aria-label={MENU_COPY.searchLabel}
            enterKeyHint="search"
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className={s.searchClear}
              onClick={() => setQuery('')}
              aria-label={MENU_COPY.searchClear}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </label>
      </header>

      {tabs.length > 0 && <CategoryTabs ref={tabsRef} tabs={tabs} activeId={activeId} onSelect={selectCategory} />}

      {sections.length === 0 && (
        <div className={s.wrap}>
          <div className={s.empty} role="status">
            <p>{MENU_COPY.searchEmpty(query.trim())}</p>
            <button type="button" onClick={() => setQuery('')}>
              {MENU_COPY.searchClear}
            </button>
          </div>
        </div>
      )}

      {sections.map((sec) => {
        const { Body, tone, Decor } = rendererFor(sec.category.id)
        const id = sectionId(sec.category.id)
        const { sticker } = sec.meta
        return (
          <section
            key={sec.category.id}
            id={id}
            aria-labelledby={`${id}-title`}
            tabIndex={-1}
            className={cn(s.sec, TONE_CLASS[tone])}
          >
            <div className={s.wrap}>
              <div className={s.catHead}>
                <div className={s.t}>
                  <h2 id={`${id}-title`}>
                    <MenuIcon name={sec.meta.icon} />
                    {sec.title}
                  </h2>
                  {sec.meta.subtitle && (
                    <p>
                      {sec.meta.subtitle} {sec.meta.subtitleNote && <small>{sec.meta.subtitleNote}</small>}
                    </p>
                  )}
                </div>
                {sticker && (
                  <span
                    className={cn(s.sticker, sticker.tone && STICKER_CLASS[sticker.tone])}
                    style={{ '--r': `${sticker.rotate}deg` } as React.CSSProperties}
                    aria-hidden="true"
                  >
                    {sticker.text}
                  </span>
                )}
              </div>
              <Body category={sec.category} meta={sec.meta} items={sec.items} searching={searching} actions={actions} />
            </div>
            {Decor && <Decor />}
          </section>
        )
      })}

      <ItemSheet target={sheet} onClose={() => setSheet(null)} />
      <CartBar />
    </div>
  )
}

/** Active category = the last section whose top has passed under the sticky tabs. */
function useScrollSpy(
  tabs: TabEntry[],
  tabsRef: React.RefObject<HTMLElement | null>,
  lockUntil: React.RefObject<number>,
  setActive: (id: string) => void,
) {
  useEffect(() => {
    if (!tabs.length) return
    let frame = 0
    const update = () => {
      frame = 0
      if (performance.now() < lockUntil.current) return
      const line = (tabsRef.current?.getBoundingClientRect().bottom ?? 0) + 24
      let current = tabs[0].id
      for (const t of tabs) {
        const el = document.getElementById(sectionId(t.id))
        if (el && el.getBoundingClientRect().top <= line) current = t.id
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      if (atBottom) current = tabs[tabs.length - 1].id
      setActive(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const unlock = () => {
      lockUntil.current = 0
      onScroll()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scrollend', unlock)
    window.addEventListener('resize', onScroll)
    update()
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('scrollend', unlock)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [tabs, tabsRef, lockUntil, setActive])
}
