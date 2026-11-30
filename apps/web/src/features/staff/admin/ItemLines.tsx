'use client'

import { AdminIcon } from './AdminIcons'
import { Switch } from './PaymentTab'
import s from './admin.module.css'

/** One size row (or add-on row) as typed: prices stay strings until save. */
export type SizeLine = { key: string; id?: string; label: string; price: string }
export type AddonLine = { key: string; id?: string; name: string; price: string; isAvailable: boolean }

let seq = 0
export const newKey = () => `n${++seq}`

/** One-tap size sets. Prices of sizes already typed are kept by label. */
export const SIZE_PRESETS = [
  ['صغير', 'وسط', 'كبير'],
  ['ربع', 'نص', 'كامل'],
  ['سنجل', 'دبل'],
  ['ساندويش', 'وجبة'],
] as const

export function applyPreset(lines: SizeLine[], labels: readonly string[]): SizeLine[] {
  return labels.map((label) => {
    const same = lines.find((l) => l.label.trim() === label)
    return same ?? { key: newKey(), label, price: '' }
  })
}

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  return next
}

function PriceInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      dir="ltr"
      inputMode="decimal"
      placeholder="₪"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

export function SizesEditor({ lines, onChange }: { lines: SizeLine[]; onChange: (l: SizeLine[]) => void }) {
  const set = (i: number, patch: Partial<SizeLine>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  return (
    <div className={s.field}>
      <div className={s.chips} role="group" aria-label="أحجام جاهزة">
        {SIZE_PRESETS.map((p) => (
          <button key={p.join()} type="button" className={s.chip} onClick={() => onChange(applyPreset(lines, p))}>
            {p.join(' / ')}
          </button>
        ))}
      </div>
      {lines.map((l, i) => (
        <div key={l.key} className={s.lineRow}>
          <input
            placeholder="اسم الحجم"
            aria-label={`اسم الحجم ${i + 1}`}
            value={l.label}
            onChange={(e) => set(i, { label: e.target.value })}
          />
          <PriceInput
            label={`سعر ${l.label || `الحجم ${i + 1}`}`}
            value={l.price}
            onChange={(price) => set(i, { price })}
          />
          <span className={s.rowActions}>
            <button
              type="button"
              className={s.iconBtn}
              aria-label="لفوق"
              disabled={i === 0}
              onClick={() => onChange(move(lines, i, -1))}
            >
              <AdminIcon name="up" />
            </button>
            <button
              type="button"
              className={`${s.iconBtn} ${s.bad}`}
              aria-label={`احذف ${l.label || 'الحجم'}`}
              disabled={lines.length === 1}
              onClick={() => onChange(lines.filter((_, k) => k !== i))}
            >
              <AdminIcon name="trash" />
            </button>
          </span>
        </div>
      ))}
      <button
        type="button"
        className={`${s.btn} ${s.ghost} ${s.back}`}
        disabled={lines.length >= 8}
        onClick={() => onChange([...lines, { key: newKey(), label: '', price: '' }])}
      >
        + حجم
      </button>
    </div>
  )
}

export function AddonsEditor({ lines, onChange }: { lines: AddonLine[]; onChange: (l: AddonLine[]) => void }) {
  const set = (i: number, patch: Partial<AddonLine>) =>
    onChange(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  return (
    <div className={s.field}>
      {lines.length === 0 && <span className={s.fhint}>ما في إضافات. مثلاً: جبنة، ثومية زيادة، بطاطا.</span>}
      {lines.map((l, i) => (
        <div key={l.key} className={`${s.lineRow} ${s.withSwitch} ${l.isAvailable ? '' : s.cardOff}`}>
          <input
            placeholder="اسم الإضافة"
            aria-label={`اسم الإضافة ${i + 1}`}
            value={l.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <PriceInput
            label={`سعر ${l.name || `الإضافة ${i + 1}`}`}
            value={l.price}
            onChange={(price) => set(i, { price })}
          />
          <Switch
            on={l.isAvailable}
            label={l.isAvailable ? 'متوفرة' : 'خلصانة'}
            onChange={(isAvailable) => set(i, { isAvailable })}
          />
          <button
            type="button"
            className={`${s.iconBtn} ${s.bad}`}
            aria-label={`احذف ${l.name || 'الإضافة'}`}
            onClick={() => onChange(lines.filter((_, k) => k !== i))}
          >
            <AdminIcon name="trash" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className={`${s.btn} ${s.ghost} ${s.back}`}
        disabled={lines.length >= 20}
        onClick={() => onChange([...lines, { key: newKey(), name: '', price: '', isAvailable: true }])}
      >
        + إضافة
      </button>
    </div>
  )
}
