'use client'

import Link from 'next/link'
import { formatPrice } from '@/lib/price'
import styles from './cart.module.css'
import { useCart } from './cart.store'

/** Floating dark bar at the bottom of the menu once the cart has something (every width, so it is always in view). */
export function CartBar() {
  const { count, total } = useCart()
  if (count === 0) return null

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 mx-auto max-w-[560px]">
      <Link
        href="/cart"
        aria-label={`شوف السلة: ${count} أصناف، المجموع ${formatPrice(total)}`}
        className={`${styles.barIn} pointer-events-auto flex min-h-[60px] items-center justify-between gap-3 rounded-[18px] bg-brown-700 py-2.5 ps-4 pe-2.5 font-extrabold text-white shadow-[0_10px_30px_rgba(58,36,28,0.35)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange`}
      >
        <span className="flex items-center">
          <span
            key={count}
            data-cart-target="bar"
            className={`${styles.pop} me-2 inline-grid h-[26px] min-w-[26px] place-items-center rounded-full bg-orange px-1.5 text-[14px]`}
          >
            {count}
          </span>
          بالسلة · {formatPrice(total)}
        </span>
        <span className="rounded-xl bg-orange px-4 py-2.5">شوف السلة</span>
      </Link>
    </div>
  )
}
