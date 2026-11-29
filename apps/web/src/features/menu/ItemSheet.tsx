'use client'

import type { MenuItem } from '@baladna/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cart, MAX_LINE_QTY } from '@/features/cart/cart.store'
import { QtyStepper } from '@/features/cart/QtyStepper'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { isChoiceList, itemBlurb, itemIcon } from './categories/parts'
import { MENU_COPY } from './menu.data'
import { SAMPLE_ADDONS } from './menu.extras.data'
import { MenuIcon, type IconName } from './MenuIcon'
import st from './sheet.module.css'
import { flyFromRect } from '@/features/cart/flyToCart'

export type SheetTarget = {
  item: MenuItem
  /** Size chosen on the card, preselected in the sheet. */
  variantId?: string
  categoryName: string
  categoryIcon: IconName
}

type Props = { target: SheetTarget | null; onClose: () => void }

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const SWIPE_CLOSE_PX = 110

/**
 * Item detail: bottom sheet on phones (drag the handle or picture down to close), centred dialog
 * from 760px. Native <dialog>.showModal() makes the page inert (focus stays inside) and Esc closes;
 * focus goes back to the card that opened it.
 */
export function ItemSheet({ target, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const drag = useRef<{ y0: number; dy: number } | null>(null)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const d = ref.current
    if (target && d && !d.open) {
      opener.current = document.activeElement as HTMLElement | null
      d.showModal()
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
  }, [target])

  const requestClose = useCallback(() => {
    const d = ref.current
    if (!d?.open) return
    if (reducedMotion()) d.close()
    else setClosing(true) // the panel's close animation calls close() when it ends
  }, [])

  const resetDrag = () => {
    const p = panel.current
    if (p) p.style.transform = p.style.transition = ''
  }

  const onTouchStart = (e: React.TouchEvent) => {
    if (window.innerWidth >= 760) return
    if (!(e.target as HTMLElement).closest('[data-drag]')) return
    drag.current = { y0: e.touches[0].clientY, dy: 0 }
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const g = drag.current
    if (!g || !panel.current) return
    g.dy = Math.max(0, e.touches[0].clientY - g.y0)
    panel.current.style.transition = 'none'
    panel.current.style.transform = `translateY(${g.dy}px)`
  }
  const onTouchEnd = () => {
    const g = drag.current
    drag.current = null
    const p = panel.current
    if (!g || !p) return
    if (g.dy > SWIPE_CLOSE_PX) {
      // Finish the slide from where the finger left it, then close.
      p.style.transition = 'transform .2s ease-in'
      p.style.transform = 'translateY(105%)'
      setTimeout(() => ref.current?.close(), reducedMotion() ? 0 : 200)
    } else {
      p.style.transition = 'transform .25s var(--ease-out-soft)'
      p.style.transform = ''
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="item-sheet-title"
      className={cn(st.dialog, closing && st.closing)}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClose={() => {
        setClosing(false)
        resetDrag()
        onClose()
        const back = opener.current
        opener.current = null
        if (back?.isConnected) back.focus({ preventScroll: true })
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        ref={panel}
        className={st.panel}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) ref.current?.close()
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {target && <SheetBody key={target.item.id} target={target} onDone={requestClose} />}
      </div>
    </dialog>
  )
}

function SheetBody({ target, onDone }: { target: SheetTarget; onDone: () => void }) {
  const { item } = target
  const [variantId, setVariantId] = useState(
    item.variants.some((v) => v.id === target.variantId) ? target.variantId! : item.variants[0].id,
  )
  const [addonIds, setAddonIds] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')

  const options = item.addons.length ? item.addons : (SAMPLE_ADDONS[item.categoryId] ?? [])
  const variant = item.variants.find((v) => v.id === variantId) ?? item.variants[0]
  const chosen = options.filter((a) => addonIds.includes(a.id))
  const unitPrice = variant.price + chosen.reduce((n, a) => n + a.price, 0)
  const hasSizes = item.variants.length > 1
  const flavours = isChoiceList(item)

  const add = (e: React.MouseEvent<HTMLButtonElement>) => {
    const from = e.currentTarget.getBoundingClientRect()
    cart.add({
      itemId: item.id,
      nameAr: item.nameAr,
      variantId: variant.id,
      variantLabel: hasSizes ? variant.label : '',
      unitPrice,
      addons: chosen,
      note,
      qty,
    })
    onDone()
    // The sheet is closing: start the dot from where its button was.
    flyFromRect(from)
  }

  return (
    <>
      <div className={st.grip} data-drag aria-hidden="true">
        <div className={st.grab} />
      </div>

      <div className={st.scroll}>
        <div className={st.hero} data-drag>
          <button type="button" className={st.x} onClick={onDone} aria-label="إغلاق" data-autofocus>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
          <MenuIcon name={itemIcon(item, target.categoryIcon)} />
          <span className={st.phNote}>{MENU_COPY.photoNote}</span>
        </div>

        <div>
          <p className={st.cat}>{target.categoryName}</p>
          <h2 id="item-sheet-title" className={st.name}>
            {item.nameAr}
          </h2>
          <p className={st.desc}>{itemBlurb(item) ?? MENU_COPY.descFallback}</p>
        </div>

        {hasSizes && (
          <div className={st.blk} role="group" aria-labelledby="item-sheet-sizes">
            <h3 id="item-sheet-sizes" className={st.blkHead}>
              {flavours ? 'اختار النكهة' : 'اختار الحجم'} <small>مطلوب</small>
            </h3>
            <div className={cn(st.opts, item.variants.length > 3 && st.wrapOpts)}>
              {item.variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={st.opt}
                  aria-pressed={v.id === variant.id}
                  onClick={() => setVariantId(v.id)}
                >
                  <span>{v.label}</span>
                  <b>{formatPrice(v.price)}</b>
                </button>
              ))}
            </div>
          </div>
        )}

        {options.length > 0 && (
          <fieldset className={st.blk}>
            <legend className={st.blkHead}>
              إضافات <small>{item.addons.length ? 'اختياري' : 'اختياري · أمثلة للتصميم'}</small>
            </legend>
            <div className={st.addons}>
              {options.map((a) => (
                <label key={a.id} className={st.addon}>
                  <input
                    type="checkbox"
                    checked={addonIds.includes(a.id)}
                    onChange={(e) =>
                      setAddonIds((ids) => (e.target.checked ? [...ids, a.id] : ids.filter((id) => id !== a.id)))
                    }
                  />
                  {a.name}
                  <em>+{formatPrice(a.price)}</em>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label className={st.blk}>
          <span className={st.blkHead}>
            ملاحظة للمطبخ <small>اختياري</small>
          </span>
          <textarea
            className={st.note}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={140}
            placeholder="مثلاً: بدون بصل، ثومية زيادة…"
          />
        </label>
      </div>

      <div className={st.foot}>
        <QtyStepper value={qty} onChange={setQty} min={1} max={MAX_LINE_QTY} label={item.nameAr} />
        <button type="button" className={st.go} onClick={add}>
          <span>أضف للسلة</span>
          <span aria-live="polite">{formatPrice(unitPrice * qty)}</span>
        </button>
      </div>
    </>
  )
}
