'use client'

import { useRouter } from 'next/navigation'
import { useRef } from 'react'

const TAPS = 5
const WINDOW_MS = 2500

/**
 * Plain footer text that opens the staff PIN screen after 5 quick taps. No link, no focus, no
 * cursor: customers never see it. Security still comes from the PIN, not from hiding the door.
 */
export function HiddenStaffEntry({ to, children }: { to: 'cashier' | 'admin'; children: React.ReactNode }) {
  const router = useRouter()
  const taps = useRef<number[]>([])
  return (
    <span
      className="select-none"
      onClick={() => {
        const now = Date.now()
        taps.current = [...taps.current.filter((t) => now - t < WINDOW_MS), now]
        if (taps.current.length >= TAPS) {
          taps.current = []
          router.push(`/staff/login?next=/staff/${to}`)
        }
      }}
    >
      {children}
    </span>
  )
}
