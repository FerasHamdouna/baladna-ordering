'use client'

import Link from 'next/link'
import styles from '@/features/cart/cart.module.css'
import { useCart } from '@/features/cart/cart.store'

/** Navbar cart button with the live item count; the badge pops when the count changes. */
export function CartNavButton() {
  const { count } = useCart()

  return (
    <Link
      href="/cart"
      data-cart-target="nav"
      aria-label={count > 0 ? `السلة، ${count} أصناف` : 'السلة فاضية'}
      className="relative grid size-11 place-items-center rounded-xl border-[1.5px] border-line bg-white text-brown transition hover:border-orange-600 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z" />
        <path d="M9 7V6a3 3 0 0 1 6 0v1" />
      </svg>
      {count > 0 && (
        <span
          key={count}
          aria-hidden="true"
          className={`${styles.pop} absolute -top-1.5 -left-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-orange-600 px-1 text-[11px] font-extrabold text-white`}
        >
          {count}
        </span>
      )}
    </Link>
  )
}
