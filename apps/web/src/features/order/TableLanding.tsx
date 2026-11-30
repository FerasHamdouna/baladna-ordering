'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { cart } from '@/features/cart/cart.store'
import { tableSession } from './order.storage'

/**
 * `/t/<tableToken>` (the table's QR code): remember the table on this device, then open the menu
 * (or the checkout, when the cart already has items).
 * Checkout picks «بالمطعم» with this table. `?n=7` (optional) lets the page show the table number
 * before the first order; otherwise it comes back from the API with the order.
 */
export function TableLanding({ token, number }: { token: string; number?: number }) {
  const router = useRouter()
  useEffect(() => {
    if (token.length >= 8 && token.length <= 128) tableSession.set(token, number)
    // Scanned with the phone's camera mid-order: back to checkout, cart and typed details intact.
    router.replace(cart.lines().length > 0 ? '/checkout' : '/menu')
  }, [number, router, token])

  return (
    <div className="grid min-h-[60dvh] place-items-center px-4 text-center">
      <p className="font-display text-[28px] text-brown">أهلاً فيك ببلدنا 👋 بنفتح المنيو…</p>
    </div>
  )
}
