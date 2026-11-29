'use client'

import type { AdminRatings } from '@baladna/shared'
import { ORDER_TYPE_AR } from '@/features/order/parts'
import { useEffect, useState } from 'react'
import type { TabProps } from './AdminScreen'
import s from './admin.module.css'

const when = new Intl.DateTimeFormat('ar-PS-u-nu-latn', {
  timeZone: 'Asia/Gaza',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
})

const Stars = ({ n }: { n: number }) => (
  <span className={s.starsRow} aria-label={`${n} من 5`}>
    {'★'.repeat(n)}
    <span className={s.starsOff}>{'★'.repeat(5 - n)}</span>
  </span>
)

export function RatingsTab({ api, fail }: TabProps) {
  const [filter, setFilter] = useState<number | null>(null)
  const [data, setData] = useState<AdminRatings | null>(null)

  useEffect(() => {
    let live = true
    api.ratings(filter ?? undefined).then((r) => live && setData(r), fail)
    return () => {
      live = false
    }
  }, [api, fail, filter])

  if (!data) return <p className={s.loading}>عم نحمّل…</p>

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>التقييمات</h1>
        <p>الزبون بيقيّم بعد ما ياكل، من نفس الجوال اللي طلب منه. التقييمات بتوصلك انت بس، وما بتطلع عالموقع.</p>
      </header>

      <div className={s.card}>
        <div className={s.ratingSummary}>
          <div className={s.ratingAvg}>
            <b>{data.average ?? '—'}</b>
            <span>من 5</span>
            <small>{data.count} تقييم</small>
          </div>
          <ul className={s.ratingBars}>
            {[5, 4, 3, 2, 1].map((n) => {
              const c = data.byStars[n as 1 | 2 | 3 | 4 | 5]
              return (
                <li key={n}>
                  <span>{n} ★</span>
                  <i>
                    <i style={{ width: data.count ? `${(c / data.count) * 100}%` : 0 }} />
                  </i>
                  <span className={s.num}>{c}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <div className={s.seg} role="group" aria-label="فلتر النجوم">
        <button aria-pressed={filter === null} onClick={() => setFilter(null)}>
          الكل
        </button>
        {[5, 4, 3, 2, 1].map((n) => (
          <button key={n} aria-pressed={filter === n} onClick={() => setFilter(n)}>
            {n} ★
          </button>
        ))}
      </div>

      {data.ratings.length === 0 ? (
        <p className={s.muted}>{filter ? 'ما في تقييمات بهالعدد من النجوم.' : 'لسا ما في تقييمات.'}</p>
      ) : (
        <ul className={s.list}>
          {data.ratings.map((r) => (
            <li key={`${r.orderCode}-${r.createdAt}`} className={`${s.staffRow} ${r.stars <= 2 ? s.ratingLow : ''}`}>
              <div className={s.staffMain}>
                <Stars n={r.stars} />
                <strong className={s.code}>{r.orderCode}</strong>
                <span className={s.flag}>
                  {r.orderType === 'dine_in' && r.tableNumber ? `طاولة ${r.tableNumber}` : ORDER_TYPE_AR[r.orderType]}
                </span>
                {r.customerName && <span className={s.muted}>{r.customerName}</span>}
                <span className={s.sp} />
                <span className={s.muted}>{when.format(new Date(r.createdAt))}</span>
              </div>
              {r.comment ? <p className={s.ratingComment}>{r.comment}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
