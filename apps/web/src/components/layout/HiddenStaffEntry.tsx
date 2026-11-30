'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

const TAPS = 5
const WINDOW_MS = 3000

/**
 * The staff door: 5 quick taps on the «بلدنا» name open the PIN screen, and the PIN decides where
 * the person lands (kitchen → kitchen screen, cashier → cashier board, owner → settings). No link,
 * no cursor, nothing for customers to notice; the real protection is the PIN.
 *
 * Taps are counted in the capture phase, so wrapping a <Link> works: the 5th tap cancels the
 * link's own navigation. `touch-action: manipulation` stops phones from swallowing quick taps
 * as a double-tap zoom.
 */
export function HiddenStaffEntry({
  block = false,
  children,
}: {
  /** Wrap block content (a heading, a paragraph) in a <div> instead of a <span>. */
  block?: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  const taps = useRef<number[]>([])
  const [opening, setOpening] = useState(false)
  const Tag = block ? 'div' : 'span'
  return (
    <Tag
      className="select-none [touch-action:manipulation] [-webkit-tap-highlight-color:transparent]"
      onClickCapture={(e) => {
        const now = Date.now()
        taps.current = [...taps.current.filter((t) => now - t < WINDOW_MS), now]
        const n = taps.current.length
        // The first tap behaves normally (the «بلدنا» link goes home). Quick repeats are swallowed,
        // so the page doesn't re-navigate four times while the staff member is counting.
        if (n > 1) {
          e.preventDefault()
          e.stopPropagation()
        }
        // Load the PIN screen in the background, so the 5th tap opens it at once.
        if (n === 2) router.prefetch('/staff/login')
        if (n >= TAPS) {
          taps.current = []
          setOpening(true)
          router.push('/staff/login')
        }
      }}
    >
      {children}
      {opening && (
        <span
          role="status"
          className="fixed inset-0 z-[100] grid place-items-center bg-cream/95 font-display text-2xl text-brown"
        >
          بنفتح دخول الموظفين…
        </span>
      )}
    </Tag>
  )
}
