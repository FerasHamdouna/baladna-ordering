'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { tableSession } from './order.storage'

/**
 * `/t/<tableToken>` (the table's QR code): remember the table on this device, then open the menu.
 * Checkout picks «بالمطعم» with this table. `?n=7` (optional) lets the page show the table number
 * before the first order; otherwise it comes back from the API with the order.
 */
export function TableLanding({ token, number }: { token: string; number?: number }) {
  const router = useRouter()
  useEffect(() => {
    if (token.length >= 8 && token.length <= 128) tableSession.set(token, number)
    router.replace('/menu')
  }, [number, router, token])

  return (
    <div className="grid min-h-[60dvh] place-items-center px-4 text-center">
      <p className="font-display text-[28px] text-brown">أهلاً فيك ببلدنا 👋 بنفتح المنيو…</p>
    </div>
  )
}
