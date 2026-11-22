'use client'

import { BrandLabel } from '@/components/ui/BrandLabel'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { formatPrice } from '@/lib/price'
import { cart, MAX_LINE_QTY, useCart, type CartLine } from './cart.store'
import { QtyStepper } from './QtyStepper'

export function CartView() {
  const { lines, count, total } = useCart()

  return (
    <div className="mx-auto grid max-w-[760px] gap-6 px-4 pt-2 pb-16 md:px-6 md:pt-6">
      <header className="grid justify-items-center gap-3 text-center md:justify-items-start md:text-start">
        <BrandLabel>طلبك</BrandLabel>
        <h1 className="font-display text-[clamp(34px,5vw,56px)] leading-[1.1] text-brown">السلة</h1>
      </header>

      {lines.length === 0 ? (
        <div className="grid justify-items-center gap-4 rounded-[28px] bg-white px-6 py-12 text-center">
          <p className="font-display text-[26px] text-brown">السلة فاضية</p>
          <p className="max-w-[32ch] text-[15px] font-medium text-muted">
            لسا ما اخترت إشي. افتح المنيو واختار اللي نفسك فيه.
          </p>
          <ButtonLink href="/menu">تصفّح المنيو</ButtonLink>
        </div>
      ) : (
        <>
          <ul className="grid gap-3" aria-label="أصناف السلة">
            {lines.map((line) => (
              <CartRow key={line.key} line={line} />
            ))}
          </ul>

          <section aria-label="المجموع" className="grid gap-4 rounded-[28px] bg-white p-5">
            <div className="flex items-center justify-between text-[15px] font-bold text-muted">
              <span>عدد الأصناف</span>
              <span>{count}</span>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-4">
              <span className="text-lg font-extrabold text-brown">المجموع</span>
              <span className="font-display text-[30px] leading-none text-orange-600">{formatPrice(total)}</span>
            </div>
            <button
              type="button"
              disabled
              className="min-h-13 rounded-2xl bg-brown-700 px-5 text-[17px] font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              إتمام الطلب (قريباً)
            </button>
            <ButtonLink href="/menu" variant="ghost">
              أضف أصناف ثانية
            </ButtonLink>
          </section>
        </>
      )}
    </div>
  )
}

function CartRow({ line }: { line: CartLine }) {
  const details = [line.variantLabel, ...line.addons.map((a) => a.name)].filter(Boolean).join(' · ')
  return (
    <li className="grid gap-3 rounded-[22px] bg-white p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[17px] leading-snug font-extrabold text-brown">{line.nameAr}</p>
          {details && <p className="mt-0.5 text-[13px] font-bold text-muted">{details}</p>}
          {line.note && <p className="mt-1 text-[13px] font-medium text-muted">ملاحظة: {line.note}</p>}
          <p className="mt-1 text-[13px] font-bold text-muted">{formatPrice(line.unitPrice)} للواحد</p>
        </div>
        <button
          type="button"
          onClick={() => cart.remove(line.key)}
          aria-label={`حذف ${line.nameAr} من السلة`}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-orange-100 hover:text-orange-600 focus-visible:outline-3 focus-visible:outline-brown"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
          </svg>
        </button>
      </div>
      <div className="flex items-center justify-between">
        <QtyStepper
          value={line.qty}
          onChange={(q) => cart.setQty(line.key, q)}
          min={0}
          max={MAX_LINE_QTY}
          label={line.nameAr}
        />
        <span className="text-lg font-extrabold text-orange-600">{formatPrice(line.unitPrice * line.qty)}</span>
      </div>
    </li>
  )
}
