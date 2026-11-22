'use client'

import type { OrderLinePublic, OrderPublic, OrderType } from '@baladna/shared'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import s from './order.module.css'

export { s as styles }

const STEPS = ['الطلب', 'الدفع', 'التتبّع'] as const

/** Sticky top bar with a back link, the page title and the 3-step progress (الطلب · الدفع · التتبّع). */
export function OrderShell({
  title,
  step,
  backHref,
  children,
}: {
  title: string
  step: 1 | 2 | 3
  backHref: string
  children: React.ReactNode
}) {
  return (
    <div className={s.shell}>
      <header className={s.bar}>
        <div className={s.barIn}>
          <Link href={backHref} className={s.back} aria-label="رجوع">
            →
          </Link>
          <h1>{title}</h1>
        </div>
        <div className={s.steps} aria-hidden="true">
          {STEPS.map((label, i) => (
            <span key={label} className={cn(s.st, i + 1 === step && s.stOn, i + 1 < step && s.stDone)}>
              <i />
              {label}
            </span>
          ))}
        </div>
      </header>
      {children}
    </div>
  )
}

export type SummaryLine = { key: string; qty: number; name: string; details?: string; total: number }

export function SummaryLines({ lines }: { lines: SummaryLine[] }) {
  return (
    <ul className={s.lines}>
      {lines.map((l) => (
        <li key={l.key} className={s.ln}>
          <span className={s.q}>{l.qty}</span>
          <span>
            <b>{l.name}</b>
            {l.details && <small>{l.details}</small>}
          </span>
          <span className={s.p}>{formatPrice(l.total)}</span>
        </li>
      ))}
    </ul>
  )
}

export function orderLinesToSummary(items: OrderLinePublic[]): SummaryLine[] {
  return items.map((l, i) => ({
    key: `${l.itemId}-${i}`,
    qty: l.qty,
    name: l.nameAr,
    details: lineDetails(l.variantLabel, l.addons, l.note),
    total: l.lineTotal,
  }))
}

export function lineDetails(variantLabel: string, addons: Array<{ name: string }>, note?: string | null) {
  const parts = [variantLabel !== 'عادي' ? variantLabel : '', ...addons.map((a) => `+ ${a.name}`)].filter(Boolean)
  if (note) parts.push(`«${note}»`)
  return parts.join(' · ') || undefined
}

export const ORDER_TYPE_AR: Record<OrderType, string> = {
  dine_in: 'بالمطعم',
  pickup: 'استلام',
  preorder: 'طلب مسبق',
}

/** "بالمطعم · طاولة 7", "استلام · 18:30", "طلب مسبق". */
export function orderTypeSummary(order: Pick<OrderPublic, 'type' | 'tableNumber' | 'pickupTime'>) {
  if (order.type === 'dine_in') return order.tableNumber ? `بالمطعم · طاولة ${order.tableNumber}` : 'بالمطعم'
  if (order.type === 'pickup') return order.pickupTime ? `استلام · ${clockTime(order.pickupTime)}` : 'استلام'
  return 'طلب مسبق'
}

const TIME_FMT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Gaza' })

/** "18:30" in Gaza time (the restaurant's clock), whatever the phone's zone. */
export function clockTime(iso: string) {
  return TIME_FMT.format(new Date(iso))
}

/** Copy button that turns green with «تم النسخ ✓» for a moment. */
export function CopyButton({ text, label = 'نسخ' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Older WebViews: fall back to a hidden textarea.
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
      } catch {
        // nothing else to try
      }
      ta.remove()
    }
    setDone(true)
  }

  return (
    <button type="button" className={cn(s.copy, done && s.copyDone)} onClick={copy} aria-live="polite">
      {done ? 'تم النسخ ✓' : label}
    </button>
  )
}

/** Full-page message (loading, not found, expired…) inside the order shell. */
export function PageMessage({ title, children, icon }: { title: string; icon?: string; children?: React.ReactNode }) {
  return (
    <main className={cn(s.page, s.pageNoFoot)}>
      <section className={cn(s.card, s.empty)}>
        {icon && (
          <span aria-hidden="true" style={{ fontSize: 44 }}>
            {icon}
          </span>
        )}
        <p>{title}</p>
        {children}
      </section>
    </main>
  )
}
