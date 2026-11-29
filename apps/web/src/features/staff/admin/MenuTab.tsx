'use client'

import { type AdminMenu, type AdminMenuItem, Price, type UpdateMenuItemInput } from '@baladna/shared'
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { Switch } from './PaymentTab'
import s from './admin.module.css'

type Filter = 'all' | 'review' | 'soldout'

/** Prices being typed, keyed by variant/addon id. */
type Draft = Record<string, string>

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

export function MenuTab({ api, notify, fail }: TabProps) {
  const [menu, setMenu] = useState<AdminMenu | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    api.menu().then(setMenu, fail)
  }, [api, fail])

  const replace = (item: AdminMenuItem) =>
    setMenu(
      (m) =>
        m && {
          categories: m.categories.map((c) => ({ ...c, items: c.items.map((i) => (i.id === item.id ? item : i)) })),
        },
    )

  const counts = useMemo(() => {
    const all = menu?.categories.flatMap((c) => c.items) ?? []
    return { review: all.filter((i) => i.priceReview).length, soldout: all.filter((i) => !i.isAvailable).length }
  }, [menu])

  if (!menu) return <p className={s.loading}>عم نحمّل…</p>

  const needle = q.trim()
  const shown = menu.categories
    .map((c) => ({
      ...c,
      items: c.items.filter(
        (i) =>
          (!needle || i.nameAr.includes(needle) || c.nameAr.includes(needle)) &&
          (filter === 'all' || (filter === 'review' ? i.priceReview : !i.isAvailable)),
      ),
    }))
    .filter((c) => c.items.length > 0)

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>المنيو</h1>
        <p>علّم الصنف «خلصان» ليختفي من المنيو فوراً، ورجّعه لما يتوفر. تعديل الأسعار بيأثر على الطلبات الجديدة بس.</p>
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
              ['all', 'الكل'],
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

      {shown.length === 0 && <p className={s.muted}>ما في أصناف هون.</p>}

      {shown.map((c) => (
        <div key={c.id} className={s.cat}>
          <h2>
            {c.nameAr}
            {!c.isActive && <span className={s.flag}>القسم مخفي</span>}
          </h2>
          <ul className={s.list}>
            {c.items.map((i) => (
              <ItemRow
                key={i.id}
                item={i}
                open={open === i.id}
                onToggle={() => setOpen(open === i.id ? null : i.id)}
                save={async (body, msg) => {
                  try {
                    replace(await api.updateItem(i.id, body))
                    notify(msg)
                    return true
                  } catch (e) {
                    fail(e)
                    return false
                  }
                }}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function ItemRow({
  item,
  open,
  onToggle,
  save,
}: {
  item: AdminMenuItem
  open: boolean
  onToggle: () => void
  save: (body: UpdateMenuItemInput, msg: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<Draft>({})
  const [addonsOn, setAddonsOn] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const priceOf = (id: string, current: number) => draft[id] ?? fmt(current)
  const dirty =
    item.variants.some((v) => draft[v.id] !== undefined && draft[v.id] !== fmt(v.price)) ||
    item.addons.some(
      (a) =>
        (draft[a.id] !== undefined && draft[a.id] !== fmt(a.price)) ||
        (addonsOn[a.id] !== undefined && addonsOn[a.id] !== a.isAvailable),
    )

  const go = async (body: UpdateMenuItemInput, msg: string) => {
    setBusy(true)
    const ok = await save(body, msg)
    setBusy(false)
    return ok
  }

  const savePrices = async () => {
    const variants: { id: string; price: number }[] = []
    const addons: { id: string; price?: number; isAvailable?: boolean }[] = []
    for (const v of item.variants) {
      if (draft[v.id] === undefined || draft[v.id] === fmt(v.price)) continue
      const p = Price.safeParse(Number(draft[v.id]))
      if (draft[v.id]!.trim() === '' || !p.success) return setErr(`سعر «${v.label}» مش مزبوط`)
      variants.push({ id: v.id, price: p.data })
    }
    for (const a of item.addons) {
      const entry: { id: string; price?: number; isAvailable?: boolean } = { id: a.id }
      if (draft[a.id] !== undefined && draft[a.id] !== fmt(a.price)) {
        const p = Price.safeParse(Number(draft[a.id]))
        if (draft[a.id]!.trim() === '' || !p.success) return setErr(`سعر «${a.name}» مش مزبوط`)
        entry.price = p.data
      }
      if (addonsOn[a.id] !== undefined && addonsOn[a.id] !== a.isAvailable) entry.isAvailable = addonsOn[a.id]
      if (entry.price !== undefined || entry.isAvailable !== undefined) addons.push(entry)
    }
    setErr('')
    const ok = await go(
      { ...(variants.length ? { variants } : {}), ...(addons.length ? { addons } : {}) },
      `انحفظت أسعار ${item.nameAr}`,
    )
    if (ok) {
      setDraft({})
      setAddonsOn({})
    }
  }

  return (
    <li className={`${s.itemRow} ${item.isAvailable ? '' : s.cardOff}`}>
      <div className={s.itemMain}>
        <button className={s.itemName} aria-expanded={open} onClick={onToggle}>
          <strong>{item.nameAr}</strong>
          <span className={`${s.muted} ${s.num}`}>{item.variants.map((v) => `${fmt(v.price)}`).join(' / ')} ₪</span>
          {item.priceReview && <span className={`${s.flag} ${s.warn}`}>للمراجعة</span>}
        </button>
        <Switch
          on={item.isAvailable}
          label={item.isAvailable ? 'متوفر' : 'خلصان'}
          disabled={busy}
          onChange={(on) =>
            go({ isAvailable: on }, on ? `${item.nameAr} رجع متوفر` : `${item.nameAr} خلصان، اختفى من المنيو`)
          }
        />
      </div>

      {open && (
        <div className={s.itemEdit}>
          {item.priceReview && (
            <div className={s.review}>
              <span>
                المطبوع: <b className={s.num}>{item.priceReview.printed}</b> · الموقع القديم:{' '}
                <b className={s.num}>{item.priceReview.oldSite}</b>
              </span>
              <button
                className={`${s.btn} ${s.softOk}`}
                disabled={busy}
                onClick={() => go({ confirmPrices: true }, `تأكدت أسعار ${item.nameAr}`)}
              >
                الأسعار الحالية صح
              </button>
            </div>
          )}
          <div className={s.prices}>
            {item.variants.map((v) => (
              <label key={v.id} className={s.priceField}>
                <span>{v.label}</span>
                <span className={s.withUnit}>
                  <input
                    dir="ltr"
                    inputMode="decimal"
                    value={priceOf(v.id, v.price)}
                    onChange={(e) => setDraft({ ...draft, [v.id]: e.target.value })}
                  />
                  <span>₪</span>
                </span>
              </label>
            ))}
          </div>
          {item.addons.length > 0 && (
            <>
              <h3 className={s.subHead}>الإضافات</h3>
              <div className={s.prices}>
                {item.addons.map((a) => {
                  const on = addonsOn[a.id] ?? a.isAvailable
                  return (
                    <div key={a.id} className={`${s.priceField} ${on ? '' : s.cardOff}`}>
                      <span>{a.name}</span>
                      <span className={s.withUnit}>
                        <input
                          dir="ltr"
                          inputMode="decimal"
                          aria-label={`سعر ${a.name}`}
                          value={priceOf(a.id, a.price)}
                          onChange={(e) => setDraft({ ...draft, [a.id]: e.target.value })}
                        />
                        <span>₪</span>
                      </span>
                      <Switch
                        on={on}
                        label={on ? 'متوفرة' : 'خلصانة'}
                        onChange={(v) => setAddonsOn({ ...addonsOn, [a.id]: v })}
                      />
                    </div>
                  )
                })}
              </div>
            </>
          )}
          {err && <p className={s.err}>{err}</p>}
          <div className={s.actions}>
            <button className={`${s.btn} ${s.ok}`} disabled={busy || !dirty} onClick={savePrices}>
              حفظ الأسعار
            </button>
            {dirty && (
              <button
                className={`${s.btn} ${s.ghost}`}
                onClick={() => {
                  setDraft({})
                  setAddonsOn({})
                  setErr('')
                }}
              >
                تراجع
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}
