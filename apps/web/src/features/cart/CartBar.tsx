'use client'

import Link from 'next/link'
import { formatPrice } from '@/lib/price'
import styles from './cart.module.css'
import { useCart } from './cart.store'

/** Phones only: sticky "view cart" bar at the bottom of the menu once the cart has something. */
export function CartBar() {
  const { count, total } = useCart()
  if (count === 0) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden">
      <Link
        href="/cart"
        className={`${styles.barIn} pointer-events-auto flex min-h-14 items-center gap-3 rounded-2xl bg-brown-700 px-4 text-white shadow-[0_12px_30px_rgba(26,16,12,0.35)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange`}
      >
        <span
          key={count}
          className={`${styles.pop} grid h-8 min-w-8 place-items-center rounded-full bg-orange-600 px-2 text-[15px] font-extrabold`}
        >
          {count}
        </span>
        <span className="flex-1 text-[17px] font-extrabold">عرض السلة</span>
        <span className="text-[17px] font-extrabold">{formatPrice(total)}</span>
      </Link>
    </div>
  )
}
