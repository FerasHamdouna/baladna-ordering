import type { MenuItem } from '@baladna/shared'
import { formatPrice } from '@/lib/price'
import { CATEGORY_ART } from './menu.data'
import { ThumbArt } from './ThumbArt'

type Props = {
  item: MenuItem
  onOpen: (item: MenuItem) => void
  /** Quick "+": adds straight to the cart when there is nothing to choose, else opens the sheet. */
  onQuickAdd: (item: MenuItem) => void
}

export function MenuItemCard({ item, onOpen, onQuickAdd }: Props) {
  const prices = item.variants.map((v) => v.price)
  const minPrice = Math.min(...prices)
  const hasSizes = item.variants.length > 1
  const priceVaries = Math.max(...prices) > minPrice
  const needsChoice = hasSizes || item.addons.length > 0

  return (
    <article className="relative flex min-h-[116px] gap-3 rounded-[22px] bg-white p-3 ps-4 shadow-[0_1px_0_var(--color-line),0_6px_18px_rgba(78,49,39,0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_1px_0_var(--color-line),0_10px_24px_rgba(78,49,39,0.1)] has-[button:active]:scale-[0.985]">
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
        <h3 className="text-[17px] leading-snug font-extrabold text-brown">
          {/* The whole card is this button's hit area. */}
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="text-start after:absolute after:inset-0 after:rounded-[22px] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-brown"
          >
            {item.nameAr}
          </button>
        </h3>
        {item.description && <p className="text-[13px] leading-relaxed font-medium text-muted">{item.description}</p>}
        {hasSizes && (
          <p className="text-[13px] font-bold text-brown/80">
            <span className="sr-only">الخيارات: </span>
            {item.variants.map((v) => v.label).join(' · ')}
          </p>
        )}
        <p className="mt-auto pt-1 text-[16px] font-extrabold text-orange-600">
          {priceVaries && <span className="text-[13px] font-bold text-muted">من </span>}
          {formatPrice(minPrice)}
        </p>
      </div>

      <div className="relative grid size-[92px] shrink-0 place-items-center self-center rounded-[18px] bg-peach">
        <ThumbArt art={CATEGORY_ART[item.categoryId] ?? 'plate'} />
        <button
          type="button"
          onClick={() => onQuickAdd(item)}
          aria-label={needsChoice ? `اختر خيارات ${item.nameAr}` : `أضف ${item.nameAr} للسلة`}
          className="absolute -bottom-2 -left-2 z-10 grid size-11 place-items-center rounded-full bg-orange-600 text-white shadow-[var(--shadow-brand)] ring-4 ring-white transition hover:bg-brown-700 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown active:scale-90"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </article>
  )
}
