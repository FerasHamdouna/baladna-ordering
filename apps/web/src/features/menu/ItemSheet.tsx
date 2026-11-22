'use client'

import type { MenuItem } from '@baladna/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cart, MAX_LINE_QTY } from '@/features/cart/cart.store'
import { QtyStepper } from '@/features/cart/QtyStepper'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import styles from './menu.module.css'

type Props = {
  /** The item to show; null keeps the sheet closed. */
  item: MenuItem | null
  onClose: () => void
}

/**
 * Item detail as a bottom sheet (centred dialog from md up). Native <dialog>.showModal()
 * makes the page inert (focus stays inside), Esc closes, and focus returns to the card.
 */
export function ItemSheet({ item, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const d = ref.current
    if (item && d && !d.open) d.showModal()
  }, [item])

  const requestClose = useCallback(() => {
    const d = ref.current
    if (!d?.open) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) d.close()
    else setClosing(true) // the panel's slide-down animation calls close() when it ends
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby="item-sheet-title"
      className={cn(styles.dialog, closing && styles.closing)}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClose={() => {
        setClosing(false)
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        className={styles.panel}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) ref.current?.close()
        }}
      >
        {item && <SheetBody key={item.id} item={item} onDone={requestClose} />}
      </div>
    </dialog>
  )
}

function SheetBody({ item, onDone }: { item: MenuItem; onDone: () => void }) {
  const [variantId, setVariantId] = useState(item.variants[0].id)
  const [addonIds, setAddonIds] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')

  const variant = item.variants.find((v) => v.id === variantId) ?? item.variants[0]
  const addons = item.addons.filter((a) => addonIds.includes(a.id))
  const unitPrice = variant.price + addons.reduce((n, a) => n + a.price, 0)

  const add = () => {
    cart.add({
      itemId: item.id,
      nameAr: item.nameAr,
      variantId: variant.id,
      variantLabel: item.variants.length > 1 ? variant.label : '',
      unitPrice,
      addons,
      note,
      qty,
    })
    onDone()
  }

  return (
    <>
      <div className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-line md:hidden" aria-hidden="true" />

      <header className="flex items-start gap-3 px-5 pt-3 pb-4">
        <div className="min-w-0 flex-1">
          <h2 id="item-sheet-title" className="font-display text-[28px] leading-tight text-brown">
            {item.nameAr}
          </h2>
          {item.description && (
            <p className="mt-1 text-sm leading-relaxed font-medium text-muted">{item.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onDone}
          aria-label="إغلاق"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-cream text-brown transition hover:bg-peach focus-visible:outline-3 focus-visible:outline-brown"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="grid gap-6 overflow-y-auto overscroll-contain px-5 pb-5">
        {item.variants.length > 1 && (
          <fieldset>
            <legend className="mb-2.5 text-[15px] font-extrabold text-brown">اختر الحجم</legend>
            <div className="flex rounded-2xl bg-cream p-1">
              {item.variants.map((v) => (
                <label
                  key={v.id}
                  className="flex min-h-12 flex-1 cursor-pointer flex-col items-center justify-center rounded-xl px-2 py-1.5 text-center text-brown transition has-checked:bg-orange-600 has-checked:text-white has-checked:shadow-[var(--shadow-brand)] has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-brown"
                >
                  <input
                    type="radio"
                    name="variant"
                    value={v.id}
                    checked={v.id === variantId}
                    onChange={() => setVariantId(v.id)}
                    className="sr-only"
                  />
                  <span className="text-[15px] leading-tight font-extrabold">{v.label}</span>
                  <span className="text-[13px] font-bold opacity-90">{formatPrice(v.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {item.addons.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-[15px] font-extrabold text-brown">إضافات</legend>
            <ul className="grid gap-2">
              {item.addons.map((a) => (
                <li key={a.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] border-line bg-white px-4 transition has-checked:border-orange-600 has-checked:bg-orange-100 has-focus-visible:outline-3 has-focus-visible:outline-brown">
                    <input
                      type="checkbox"
                      checked={addonIds.includes(a.id)}
                      onChange={(e) =>
                        setAddonIds((ids) => (e.target.checked ? [...ids, a.id] : ids.filter((id) => id !== a.id)))
                      }
                      className="size-5 accent-[var(--color-orange-600)]"
                    />
                    <span className="flex-1 text-[15px] font-bold text-brown">{a.name}</span>
                    <span className="text-sm font-extrabold text-orange-600">+{formatPrice(a.price)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        <label className="grid gap-2">
          <span className="text-[15px] font-extrabold text-brown">
            ملاحظة للمطبخ <span className="font-medium text-muted">(اختياري)</span>
          </span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={140}
            rows={2}
            placeholder="مثلاً: بدون بصل، زيادة ثومية"
            className="resize-none rounded-2xl border-[1.5px] border-line bg-white px-4 py-3 text-[15px] font-medium text-brown placeholder:text-muted/80 focus:border-orange-600 focus:outline-none"
          />
        </label>
      </div>

      <footer className="flex items-center gap-3 border-t border-line bg-white px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <QtyStepper value={qty} onChange={setQty} min={1} max={MAX_LINE_QTY} label={item.nameAr} />
        <button
          type="button"
          onClick={add}
          className="flex min-h-13 flex-1 items-center justify-between gap-2 rounded-2xl bg-orange px-5 text-[19px] font-extrabold text-white shadow-[var(--shadow-brand)] transition hover:bg-orange-600 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown active:scale-[0.98]"
        >
          <span>أضف للسلة</span>
          <span>{formatPrice(unitPrice * qty)}</span>
        </button>
      </footer>
    </>
  )
}
