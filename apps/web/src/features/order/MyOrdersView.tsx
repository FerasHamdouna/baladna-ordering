'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useState } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { useHydrated, useRecentOrders } from './order.storage'
import { clockTime, ORDER_TYPE_AR, styles as s } from './parts'

const DATE_FMT = new Intl.DateTimeFormat('ar', { day: 'numeric', month: 'long', timeZone: 'Asia/Gaza' })

/** «تتبّع طلبي»: orders placed from this device, plus "open by code" for anything else. */
export function MyOrdersView() {
  const router = useRouter()
  const hydrated = useHydrated()
  const orders = useRecentOrders()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  function open(e: React.FormEvent) {
    e.preventDefault()
    const digits = code.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '')
    if (!digits) {
      setError('اكتب رقم الطلب، مثلاً B-027')
      return
    }
    router.push(`/order/B-${digits.padStart(3, '0')}`)
  }

  return (
    <div className={s.shell}>
      <main className={cn(s.page, s.pageNoFoot)} style={{ maxWidth: 640 }}>
        <h1 className="font-display text-[clamp(34px,5vw,48px)] leading-[1.1] text-brown">تتبّع طلبي</h1>

        <section className={s.card}>
          <h2>طلباتك من هالجوال</h2>
          {!hydrated ? (
            <p className={s.hint}>لحظة…</p>
          ) : orders.length === 0 ? (
            <div className={s.empty}>
              <p>ما في طلبات لسا</p>
              <p className={s.hint}>لما تطلب من الموقع، طلبك بيظهر هون وبتقدر تتابعه.</p>
              <ButtonLink href="/menu">اطلب من المنيو</ButtonLink>
            </div>
          ) : (
            <ul className={s.lines}>
              {orders.map((o) => (
                <li key={`${o.code}-${o.createdAt}`}>
                  <Link href={`/order/${encodeURIComponent(o.code)}`} className={s.orderRow}>
                    <div>
                      <b>{o.code}</b>
                      <small>
                        {ORDER_TYPE_AR[o.type]} · {DATE_FMT.format(new Date(o.createdAt))} {clockTime(o.createdAt)} ·{' '}
                        {formatPrice(o.total)}
                      </small>
                    </div>
                    <span aria-hidden="true">‹</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={s.card}>
          <h2>عندك رقم طلب؟</h2>
          <form className={s.field} onSubmit={open} noValidate>
            <label htmlFor="track-code">رقم الطلب</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="track-code"
                className={s.ltr}
                dir="ltr"
                inputMode="numeric"
                placeholder="B-027"
                value={code}
                onChange={(e) => (setCode(e.target.value), setError(null))}
                aria-invalid={error ? 'true' : undefined}
              />
              <button type="submit" className={cn(s.btn, s.dark)}>
                تتبّع
              </button>
            </div>
            {error && <span className={s.err}>{error}</span>}
          </form>
        </section>
      </main>
    </div>
  )
}
