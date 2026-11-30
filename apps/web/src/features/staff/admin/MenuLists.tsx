'use client'

import type { AdminCategory, AdminMenuItem } from '@baladna/shared'
import { useState } from 'react'
import { Icon } from '../cashier/Icon'
import { AdminIcon } from './AdminIcons'
import { Switch } from './PaymentTab'
import { askConfirm } from './Dialog'
import s from './admin.module.css'

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

/** Runs one request at a time for a row; returns false when it failed (the caller already toasted). */
export type Run = (job: () => Promise<unknown>) => Promise<boolean>

export function MoveButtons({ first, last, onMove }: { first: boolean; last: boolean; onMove: (d: 'up' | 'down') => void }) {
  return (
    <span className={s.moveBtns}>
      <button type="button" className={s.iconBtn} aria-label="لفوق" disabled={first} onClick={() => onMove('up')}>
        <AdminIcon name="up" />
      </button>
      <button type="button" className={s.iconBtn} aria-label="لتحت" disabled={last} onClick={() => onMove('down')}>
        <AdminIcon name="down" />
      </button>
    </span>
  )
}

// ── Categories ──────────────────────────────────────────────────────────────

export function CategoryList({
  categories,
  run,
  onOpen,
  onMove,
  onAdd,
}: {
  categories: AdminCategory[]
  run: Run
  onOpen: (id: string) => void
  onMove: (id: string, d: 'up' | 'down') => void
  onAdd: (name: string) => Promise<boolean>
}) {
  const [name, setName] = useState('')
  return (
    <>
      <ul className={s.list}>
        {categories.map((c, i) => (
          <li key={c.id} className={`${s.catRow} ${c.isActive ? '' : s.cardOff}`}>
            <MoveButtons first={i === 0} last={i === categories.length - 1} onMove={(d) => onMove(c.id, d)} />
            <button type="button" className={s.catOpen} onClick={() => onOpen(c.id)}>
              <strong>{c.nameAr}</strong>
              {!c.isActive && <span className={s.flag}>مخفي</span>}
              <span className={s.num}>{c.items.length} صنف</span>
              <Icon name="chevL" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className={s.inlineForm}
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          void run(async () => {
            if (await onAdd(name.trim())) setName('')
          })
        }}
      >
        <label className={s.search}>
          <input placeholder="اسم قسم جديد" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className={`${s.btn} ${s.ok}`} disabled={!name.trim()}>
          + قسم
        </button>
      </form>
    </>
  )
}

/** Category header inside its items view: rename, hide/show, delete. */
export function CategoryHead({
  category,
  run,
  onRename,
  onActive,
  onDelete,
}: {
  category: AdminCategory
  run: Run
  onRename: (name: string) => Promise<unknown>
  onActive: (on: boolean) => Promise<unknown>
  onDelete: () => Promise<unknown>
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(category.nameAr)
  return (
    <div className={s.card}>
      {editing ? (
        <form
          className={s.inlineForm}
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => onRename(name.trim())).then((ok) => ok && setEditing(false))
          }}
        >
          <label className={s.search}>
            <input
              aria-label="اسم القسم"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>
          <button type="submit" className={`${s.btn} ${s.ok}`} disabled={!name.trim()}>
            حفظ
          </button>
          <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(false)}>
            إلغاء
          </button>
        </form>
      ) : (
        <div className={s.cardHead}>
          <h2 className="text-lg font-extrabold">{category.nameAr}</h2>
          <button
            type="button"
            className={s.iconBtn}
            aria-label="غيّر اسم القسم"
            onClick={() => {
              setName(category.nameAr)
              setEditing(true)
            }}
          >
            <AdminIcon name="edit" />
          </button>
        </div>
      )}
      <div className={s.rowActions}>
        <Switch
          on={category.isActive}
          label={category.isActive ? 'ظاهر بالمنيو' : 'مخفي من المنيو'}
          onChange={(on) => void run(() => onActive(on))}
        />
        <button
          type="button"
          className={`${s.btn} ${s.bad}`}
          onClick={() => {
            const n = category.items.length
            void askConfirm({
              title: `تحذف قسم «${category.nameAr}»؟`,
              message: n ? `مع ${n} صنف فيه. ما في رجعة.` : 'ما في رجعة.',
              confirmLabel: 'احذف القسم',
              danger: true,
            }).then((ok) => ok && run(onDelete))
          }}
        >
          حذف القسم
        </button>
      </div>
    </div>
  )
}

// ── Items ───────────────────────────────────────────────────────────────────

export function ItemLine({
  item,
  first,
  last,
  run,
  onOpen,
  onMove,
  onAvailable,
  categoryName,
}: {
  item: AdminMenuItem
  first?: boolean
  last?: boolean
  run: Run
  onOpen: () => void
  /** Omitted in search results (no order to change there). */
  onMove?: (d: 'up' | 'down') => void
  onAvailable: (on: boolean) => Promise<unknown>
  categoryName?: string
}) {
  const off = !item.isAvailable || item.isHidden
  return (
    <li className={`${s.catRow} ${off ? s.cardOff : ''}`}>
      {onMove && <MoveButtons first={Boolean(first)} last={Boolean(last)} onMove={onMove} />}
      <button type="button" className={s.catOpen} onClick={onOpen}>
        <span className={s.thumb}>
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded menu photo */}
          {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <AdminIcon name="photo" />}
        </span>
        <span className="grid min-w-0 gap-0.5">
          <strong>{item.nameAr}</strong>
          <span className={`${s.muted} ${s.num}`}>
            {categoryName ? `${categoryName} · ` : ''}
            {item.variants.map((v) => fmt(v.price)).join(' / ')} ₪
          </span>
          <span className="flex flex-wrap gap-1">
            {item.isHidden && <span className={s.flag}>مخفي</span>}
            {item.isFeatured && <span className={`${s.flag} ${s.info}`}>الأكثر طلباً</span>}
            {item.priceReview && <span className={`${s.flag} ${s.warn}`}>للمراجعة</span>}
          </span>
        </span>
      </button>
      <Switch
        on={item.isAvailable}
        label={item.isAvailable ? 'متوفر' : 'خلصان'}
        onChange={(on) => void run(() => onAvailable(on))}
      />
    </li>
  )
}
