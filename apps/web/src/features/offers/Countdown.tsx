'use client'

import { useSyncExternalStore } from 'react'

const subscribe = (onTick: () => void) => {
  const id = setInterval(onTick, 1000)
  return () => clearInterval(id)
}
const nowInSeconds = () => Math.floor(Date.now() / 1000)
// The server (and the hydration pass) render placeholders, so markup always matches.
const serverNow = () => null

const pad = (n: number) => String(n).padStart(2, '0')

/** Live «days hh:mm:ss» countdown to `endsAt` (ISO string). */
export function Countdown({ endsAt }: { endsAt: string }) {
  const now = useSyncExternalStore(subscribe, nowInSeconds, serverNow)

  if (now === null) return <Boxes parts={['--', '--', '--']} />

  const left = Math.max(0, Math.floor(Date.parse(endsAt) / 1000) - now)
  if (left === 0) return <span className="font-extrabold text-orange-600">انتهى العرض</span>

  const days = Math.floor(left / 86400)
  const parts = [pad(Math.floor((left % 86400) / 3600)), pad(Math.floor((left % 3600) / 60)), pad(left % 60)]
  return <Boxes parts={parts} days={days} />
}

function Boxes({ parts, days = 0 }: { parts: string[]; days?: number }) {
  const box = 'min-w-[38px] rounded-lg bg-brown-700 px-2 py-1.5 text-center text-white tabular-nums'
  return (
    <span className="inline-flex items-center gap-1.5 font-extrabold">
      {days > 0 && (
        <>
          <span className={box}>{days}</span>
          <span>{days === 1 ? 'يوم' : days === 2 ? 'يومين' : 'أيام'}</span>
        </>
      )}
      <span dir="ltr" className="inline-flex items-center gap-1.5 font-sans">
        {parts.map((p, i) => (
          <span key={i} className="contents">
            {i > 0 && <span aria-hidden="true">:</span>}
            <span className={box}>{p}</span>
          </span>
        ))}
      </span>
    </span>
  )
}
