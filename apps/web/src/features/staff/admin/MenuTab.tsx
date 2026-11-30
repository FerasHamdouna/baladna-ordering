'use client'

import type { AdminCategory, AdminMenu, AdminMenuItem } from '@baladna/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { ItemForm } from './ItemForm'
import { CategoryHead, CategoryList, ItemLine, type Run } from './MenuLists'
import s from './admin.module.css'

type Filter = 'all' | 'review' | 'soldout'
type View =
  { at: 'cats' } | { at: 'cat'; id: string } | { at: 'item'; categoryId: string; itemId: string | null; back: View }

/**
 * The owner's menu editor: categories → a category's items → one item's form. Every change goes
 * to the API, which clears the customer menu's cache, so it shows on /menu right away.
 */
export function MenuTab(props: TabProps) {
  const { api, notify, fail } = props
  const [menu, setMenu] = useState<AdminMenu | null>(null)
  const [view, setView] = useState<View>({ at: 'cats' })
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.menu().then(setMenu, fail)
  }, [api, fail])

  const go = (v: View) => {
    setView(v)
    window.scrollTo({ top: 0 })
  }

  const run: Run = useCallback(
    async (job) => {
      if (busy) return false
      setBusy(true)
      try {
        await job()
        return true
      } catch (e) {
        fail(e)
        return false
      } finally {
        setBusy(false)
      }
    },
    [busy, fail],
  )

  const putCategory = (c: AdminCategory) =>
    setMenu((m) => m && { categories: m.categories.map((x) => (x.id === c.id ? c : x)) })

  /** Puts a saved item in its (maybe new) category, at the end when it moved there. */
  const putItem = (item: AdminMenuItem) =>
    setMenu(
      (m) =>
        m && {
          categories: m.categories.map((c) => {
            const has = c.items.some((i) => i.id === item.id)
            if (c.id === item.categoryId) {
              return { ...c, items: has ? c.items.map((i) => (i.id === item.id ? item : i)) : [...c.items, item] }
            }
            return has ? { ...c, items: c.items.filter((i) => i.id !== item.id) } : c
          }),
        },
    )
  const dropItem = (id: string) =>
    setMenu((m) => m && { categories: m.categories.map((c) => ({ ...c, items: c.items.filter((i) => i.id !== id) })) })

  const setAvailable = async (item: AdminMenuItem, on: boolean) => {
    putItem(await api.updateItem(item.id, { isAvailable: on }))
    notify(on ? `${item.nameAr} رجع متوفر` : `${item.nameAr} خلصان، اختفى من المنيو`)
  }

  const all = useMemo(() => menu?.categories.flatMap((c) => c.items.map((i) => ({ item: i, cat: c }))) ?? [], [menu])
  const counts = {
    review: all.filter((x) => x.item.priceReview).length,
    soldout: all.filter((x) => !x.item.isAvailable).length,
  }

  if (!menu) return <p className={s.loading}>عم نحمّل…</p>

  if (view.at === 'item') {
    const cat = menu.categories.find((c) => c.id === view.categoryId)
    const item = cat?.items.find((i) => i.id === view.itemId) ?? null
    return (
      <section className={s.section}>
        <ItemForm
          key={view.itemId ?? 'new'}
          {...props}
          item={item}
          categoryId={view.categoryId}
          categories={menu.categories}
          onSaved={(saved) => {
            putItem(saved)
            go(view.back.at === 'cat' ? { at: 'cat', id: saved.categoryId } : view.back)
          }}
          onDeleted={(id) => {
            dropItem(id)
            go(view.back)
          }}
          onClose={() => go(view.back)}
        />
      </section>
    )
  }

  // A category deleted meanwhile falls back to the list.
  const cat = view.at === 'cat' ? menu.categories.find((c) => c.id === view.id) : undefined
  if (view.at === 'cat' && cat) {
    return (
      <section className={s.section}>
        <button type="button" className={`${s.btn} ${s.ghost} ${s.back}`} onClick={() => go({ at: 'cats' })}>
          <Icon name="chevR" /> كل الأقسام
        </button>
        <CategoryHead
          key={cat.id}
          category={cat}
          run={run}
          onRename={async (nameAr) => {
            putCategory(await api.updateCategory(cat.id, { nameAr }))
            notify('انحفظ اسم القسم')
          }}
          onActive={async (isActive) => {
            putCategory(await api.updateCategory(cat.id, { isActive }))
            notify(isActive ? `قسم ${cat.nameAr} رجع ظاهر` : `قسم ${cat.nameAr} مخفي من المنيو`)
          }}
          onDelete={async () => {
            const res = await api.deleteCategory(cat.id)
            setMenu((m) => m && { categories: m.categories.filter((c) => c.id !== cat.id) })
            notify(res.archived ? `انحذف قسم ${cat.nameAr} (الطلبات القديمة محفوظة)` : `انحذف قسم ${cat.nameAr}`)
            go({ at: 'cats' })
          }}
        />
        {cat.items.length === 0 && <p className={s.muted}>ما في أصناف بهالقسم لسا.</p>}
        <ul className={s.list}>
          {cat.items.map((i, k) => (
            <ItemLine
              key={i.id}
              item={i}
              first={k === 0}
              last={k === cat.items.length - 1}
              run={run}
              onOpen={() => go({ at: 'item', categoryId: cat.id, itemId: i.id, back: view })}
              onMove={(d) => void run(async () => putCategory(await api.moveItem(i.id, d)))}
              onAvailable={(on) => setAvailable(i, on)}
            />
          ))}
        </ul>
        <button
          type="button"
          className={`${s.btn} ${s.ok} ${s.big}`}
          onClick={() => go({ at: 'item', categoryId: cat.id, itemId: null, back: view })}
        >
          + صنف جديد
        </button>
      </section>
    )
  }

  const needle = q.trim()
  const searching = needle !== '' || filter !== 'all'
  const found = all.filter(
    ({ item, cat }) =>
      (!needle || item.nameAr.includes(needle) || cat.nameAr.includes(needle)) &&
      (filter === 'all' || (filter === 'review' ? item.priceReview : !item.isAvailable)),
  )

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>المنيو</h1>
        <p>
          افتح القسم لتضيف أو تعدّل أصنافه. «خلصان» بيخفي الصنف من المنيو فوراً لحد ما ترجّعه. تعديل الأسعار بيأثر على
          الطلبات الجديدة بس.
        </p>
      </header>

      {counts.review > 0 && (
        <div className={s.banner} role="alert">
          <Icon name="alert" />
          <span>
            في {counts.review} أصناف سعرها بالمنيو المطبوع غير عن الموقع القديم. اعتمدنا المطبوع؛ أكّد السعر أو عدّله.
          </span>
          <button className={`${s.btn} ${s.ghost}`} onClick={() => setFilter('review')}>
            ورجيني إياهم
          </button>
        </div>
      )}

      <div className={s.toolbar}>
        <label className={s.search}>
          <Icon name="search" />
          <input type="search" placeholder="دوّر على صنف" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className={s.seg} role="group" aria-label="فلتر">
          {(
            [
              ['all', 'الأقسام'],
              ['review', `للمراجعة (${counts.review})`],
              ['soldout', `خلصان (${counts.soldout})`],
            ] as const
          ).map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {searching ? (
        <>
          {found.length === 0 && <p className={s.muted}>ما في أصناف هون.</p>}
          <ul className={s.list}>
            {found.map(({ item, cat }) => (
              <ItemLine
                key={item.id}
                item={item}
                categoryName={cat.nameAr}
                run={run}
                onOpen={() => go({ at: 'item', categoryId: cat.id, itemId: item.id, back: { at: 'cats' } })}
                onAvailable={(on) => setAvailable(item, on)}
              />
            ))}
          </ul>
        </>
      ) : (
        <CategoryList
          categories={menu.categories}
          run={run}
          onOpen={(id) => go({ at: 'cat', id })}
          onMove={(id, d) => void run(async () => setMenu(await api.moveCategory(id, d)))}
          onAdd={async (nameAr) => {
            const c = await api.addCategory({ nameAr })
            setMenu((m) => m && { categories: [...m.categories, c] })
            notify(`انضاف قسم ${c.nameAr}. افتحه وضيف أصنافه.`)
            return true
          }}
        />
      )}
    </section>
  )
}
