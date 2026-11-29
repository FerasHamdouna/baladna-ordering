'use client'

import type { OrderPublic, OrderRating } from '@baladna/shared'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { api, ApiRequestError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { RESTAURANT } from '@/lib/restaurant'
import { recentOrders, tableSession, useHydrated } from './order.storage'
import {
  clockTime,
  OrderShell,
  orderLinesToSummary,
  orderTypeSummary,
  ORDER_TYPE_AR,
  PageMessage,
  styles as s,
  SummaryLines,
} from './parts'
import { useLiveOrder } from './useLiveOrder'

type Tone = 'orange' | 'brown' | 'green'
type Hero = { title: string; sub: string; icon: string; tone: Tone }

const waitingForArrival = (o: OrderPublic) =>
  o.type === 'preorder' && !o.timestamps.arrivedAt && (o.status === 'payment_submitted' || o.status === 'confirmed')

function heroFor(o: OrderPublic): Hero {
  if (waitingForArrival(o)) {
    return o.status === 'confirmed'
      ? { title: 'دفعتك وصلت، بنستناك', sub: 'لما توصل المطعم اكبس «وصلت» وبنبلّش نجهّز.', icon: '🚶', tone: 'orange' }
      : {
          title: 'الكاشير بيتأكد من الدفع',
          sub: 'ولما توصل المطعم اكبس «وصلت» وبنبلّش نجهّز.',
          icon: '🚶',
          tone: 'orange',
        }
  }
  switch (o.status) {
    case 'pending_payment':
      return {
        title: 'بانتظار الدفع',
        sub: 'حوّل المبلغ وارفع صورة الإشعار قبل ما تخلص المهلة.',
        icon: '💳',
        tone: 'orange',
      }
    case 'payment_submitted':
      if (o.payLater)
        return {
          title: 'الكاشير بيأكد طلبك',
          sub: 'اخترت تدفع بعد الأكل. أول ما يتأكد بيروح للمطبخ.',
          icon: '🧾',
          tone: 'orange',
        }
      return {
        title: 'الكاشير بيتأكد من الدفع',
        sub: 'عادةً أقل من دقيقتين. خليك على هالصفحة، بتتحدث لحالها.',
        icon: '🧾',
        tone: 'orange',
      }
    case 'rejected':
      return { title: 'الدفع ما تأكد', sub: 'شوف السبب تحت وارفع إيصال جديد.', icon: '⚠️', tone: 'brown' }
    case 'expired':
      return {
        title: 'انتهت مهلة الدفع',
        sub: 'ما وصلنا الإيصال بالوقت فالطلب اتلغى. إذا حوّلت، اتصل بالمطعم.',
        icon: '⌛',
        tone: 'brown',
      }
    case 'confirmed':
      return o.type === 'preorder'
        ? { title: 'وصلت ✓', sub: 'بلّغنا المطبخ، بنبلّش نجهّز طلبك هلأ.', icon: '👋', tone: 'orange' }
        : o.payLater
          ? { title: 'تم تأكيد طلبك ✓', sub: 'طلبك راح للمطبخ. بتدفع بعد الأكل.', icon: '✅', tone: 'orange' }
          : { title: 'تم تأكيد الدفع ✓', sub: 'طلبك راح للمطبخ.', icon: '✅', tone: 'orange' }
    case 'preparing':
      return { title: 'بالمطبخ 🔥', sub: 'الشيف بيجهّز طلبك هلأ. حوالي 10 دقايق.', icon: '👨‍🍳', tone: 'orange' }
    case 'ready':
      return {
        title: 'طلبك جاهز!',
        sub: o.type === 'dine_in' ? 'القرصون جاي فيه عطاولتك.' : 'تفضّل استلمه من الكاونتر.',
        icon: '🛎️',
        tone: 'green',
      }
    default:
      return { title: 'صحتين وعافية', sub: 'شكراً إنك اخترت بلدنا.', icon: '❤️', tone: 'orange' }
  }
}

type Step = { label: string; at: string | null; note?: string }

function timeline(o: OrderPublic): { steps: Step[]; now: number } {
  const t = o.timestamps
  const paid =
    !!t.confirmedAt || ['confirmed', 'preparing', 'ready', 'served', 'picked_up', 'closed'].includes(o.status)
  const steps: Step[] = [
    { label: 'استلمنا طلبك', at: t.createdAt, note: o.code },
    {
      label: o.payLater
        ? paid
          ? 'الكاشير أكّد الطلب (الدفع بعد الأكل)'
          : 'الكاشير بيأكد الطلب'
        : paid
          ? 'تم تأكيد الدفع'
          : o.status === 'pending_payment' || o.status === 'expired'
            ? 'بانتظار إيصال التحويل'
            : 'الكاشير بيتأكد من الدفع',
      at: paid ? (t.confirmedAt ?? t.paymentSubmittedAt) : null,
      note: o.status === 'payment_submitted' ? 'عادةً أقل من دقيقتين' : undefined,
    },
    {
      label: 'بالمطبخ',
      at: t.preparingAt,
      note: waitingForArrival(o) ? 'بيبلّش لما تكبس «وصلت»' : o.status === 'preparing' ? 'بنجهّزه هلأ' : undefined,
    },
    { label: 'جاهز!', at: t.readyAt },
    {
      label: o.type === 'dine_in' ? 'تم التقديم' : 'تم الاستلام',
      at: t.completedAt ?? t.closedAt,
      note: o.status === 'closed' || o.status === 'served' || o.status === 'picked_up' ? 'صحتين وعافية' : undefined,
    },
  ]
  const now = (
    {
      pending_payment: 1,
      payment_submitted: 1,
      rejected: 1,
      expired: 1,
      confirmed: 2,
      preparing: 2,
      ready: 3,
      served: 5,
      picked_up: 5,
      closed: 5,
    } as const
  )[o.status]
  return { steps, now }
}

export function TrackingView({ code }: { code: string }) {
  const hydrated = useHydrated()
  if (!hydrated) {
    return (
      <OrderShell title="تتبّع طلبك" step={3} backHref="/track">
        {null}
      </OrderShell>
    )
  }
  return <Tracking code={code} />
}

function Tracking({ code }: { code: string }) {
  const saved = recentOrders.find(code)
  const { order, error, notFound, live, accept } = useLiveOrder(code, saved?.token)
  const [arriving, setArriving] = useState(false)
  const [arriveError, setArriveError] = useState<string | null>(null)

  if (notFound) {
    return (
      <OrderShell title="تتبّع طلبك" step={3} backHref="/track">
        <PageMessage title="ما لقينا هالطلب" icon="🔎">
          <p className={s.hint}>
            رقم <b dir="ltr">{code}</b> مش موجود، أو صار قديم (الأرقام بتبلّش من جديد كل يوم).
          </p>
          <ButtonLink href="/track">طلباتي</ButtonLink>
        </PageMessage>
      </OrderShell>
    )
  }
  if (!order) {
    return (
      <OrderShell title="تتبّع طلبك" step={3} backHref="/track">
        <PageMessage title={error ? 'ما قدرنا نفتح الطلب' : 'لحظة، بنجيب طلبك…'} icon={error ? '📶' : '⏳'}>
          {error && <p className={s.hint}>{error}</p>}
        </PageMessage>
      </OrderShell>
    )
  }

  const hero = heroFor(order)
  const { steps, now } = timeline(order)
  const payHref = `/order/${encodeURIComponent(order.code)}/pay`
  const showArrived = waitingForArrival(order)
  const finished = order.status === 'served' || order.status === 'picked_up' || order.status === 'closed'
  const meta = order.type === 'dine_in' && order.tableNumber ? `طاولة ${order.tableNumber}` : ORDER_TYPE_AR[order.type]

  async function arrived() {
    if (!saved || arriving) return
    setArriving(true)
    setArriveError(null)
    try {
      // A table QR scanned after ordering means "I'm sitting here": attach the order to that table.
      const table = tableSession.get()
      const atTable = table && Date.parse(table.scannedAt) > Date.parse(order!.timestamps.createdAt)
      accept(await api.markArrived(order!.code, saved.token, atTable ? { tableToken: table.token } : {}))
    } catch (e) {
      setArriveError(e instanceof ApiRequestError ? e.message : 'ما قدرنا نبعت. جرّب كمان مرة.')
    } finally {
      setArriving(false)
    }
  }

  return (
    <OrderShell title="تتبّع طلبك" step={3} backHref="/track">
      <main className={cn(s.page, s.pageNoFoot)}>
        <div
          className={cn(s.hero, hero.tone === 'brown' && s.heroBrown, hero.tone === 'green' && s.heroGreen)}
          role="status"
          aria-live="polite"
        >
          <small>
            طلب <span dir="ltr">{order.code}</span> · {meta}
          </small>
          <h2>{hero.title}</h2>
          <p>{hero.sub}</p>
          <span className={s.big} aria-hidden="true">
            {hero.icon}
          </span>
        </div>

        {order.status === 'pending_payment' && (
          <ButtonLink href={payHref} className={s.arrived}>
            كمّل الدفع ‹
          </ButtonLink>
        )}

        {order.status === 'rejected' && (
          <div className={s.rejectBox}>
            <b>❌ الدفع ما تأكد</b>
            {order.rejectReason && <span>السبب من الكاشير: «{order.rejectReason}»</span>}
            {saved ? (
              <ButtonLink href={payHref}>ارفع إيصال جديد</ButtonLink>
            ) : (
              <span>افتح الطلب من الجوال اللي طلبت منه عشان ترفع إيصال جديد.</span>
            )}
          </div>
        )}

        {showArrived &&
          (saved ? (
            <button
              type="button"
              className={cn(s.btn, s.primary, s.arrived)}
              onClick={arrived}
              disabled={arriving}
              aria-busy={arriving}
            >
              {arriving ? 'لحظة…' : '📍 وصلت المطعم: ابدأوا التحضير'}
            </button>
          ) : (
            <p className={s.info}>
              <span aria-hidden="true">📍</span>
              <span>لما توصل، اكبس «وصلت» من الجوال اللي طلبت منه، أو احكي للكاشير رقم طلبك.</span>
            </p>
          ))}
        {arriveError && (
          <p className={s.alert} role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{arriveError}</span>
          </p>
        )}

        <section className={s.card}>
          <h2>
            حالة الطلب
            {!finished && order.status !== 'expired' && (
              <small className={cn(s.live, live && s.liveOn)}>
                <i aria-hidden="true" />
                {live ? 'مباشر' : 'بيتحدّث تلقائياً'}
              </small>
            )}
          </h2>
          <ol className={s.timeline}>
            {steps.map((st, i) => {
              const done = i < now
              const isNow = i === now
              // Notes are only set when they apply (see timeline()); times only for reached steps.
              const detail = [st.at && (done || isNow) ? clockTime(st.at) : null, st.note].filter(Boolean).join(' · ')
              return (
                <li
                  key={st.label}
                  className={cn(s.tl, done && s.tlDone, isNow && s.tlNow)}
                  aria-current={isNow ? 'step' : undefined}
                >
                  <span className={s.dot} aria-hidden="true">
                    {done ? '✓' : i + 1}
                  </span>
                  <span>
                    <b>{st.label}</b>
                    {detail && <small>{detail}</small>}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>

        {finished && saved?.token && <Rating code={order.code} token={saved.token} />}

        <aside className={cn(s.card, s.side)}>
          <h2>تفاصيل الطلب</h2>
          <SummaryLines lines={orderLinesToSummary(order.items)} />
          <div className={s.totals}>
            <div>
              <span>نوع الطلب</span>
              <span>{orderTypeSummary(order)}</span>
            </div>
            {order.note && (
              <div>
                <span>ملاحظة</span>
                <span>{order.note}</span>
              </div>
            )}
            <div className={s.total}>
              <span>المجموع</span>
              <b>{formatPrice(order.total)}</b>
            </div>
          </div>
          <a className={cn(s.btn, s.ghost)} href={RESTAURANT.phoneHref}>
            📞 اتصل بالمطعم
          </a>
          <Link href="/menu" className={s.editLink} style={{ textAlign: 'center', fontWeight: 800 }}>
            ارجع للمنيو
          </Link>
        </aside>
      </main>
    </OrderShell>
  )
}

/**
 * Private feedback for the owner (PRD §6.1), once per order after it is served. Needs the order's
 * access token, so it only shows on the phone that placed the order.
 */
function Rating({ code, token }: { code: string; token: string }) {
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  const [done, setDone] = useState<OrderRating | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.getRating(code, token).then(
      (r) => live && setDone(r.rating),
      () => live && setDone(null),
    )
    return () => {
      live = false
    }
  }, [code, token])

  async function send() {
    if (!stars || busy) return
    setBusy(true)
    setError(null)
    try {
      setDone(await api.rateOrder(code, token, { stars, comment: comment.trim() || undefined }))
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'already_rated') {
        setDone((await api.getRating(code, token).catch(() => null))?.rating ?? null)
      } else setError(e instanceof ApiRequestError ? e.message : 'ما قدرنا نبعت. جرّب كمان مرة.')
    } finally {
      setBusy(false)
    }
  }

  if (done === undefined) return null
  if (done) {
    return (
      <section className={s.card}>
        <h2 className={s.center}>شكراً على تقييمك ❤️</h2>
        <p className={cn(s.center, s.stars)} aria-label={`${done.stars} من 5`}>
          {'★'.repeat(done.stars)}
          <span style={{ opacity: 0.25 }}>{'★'.repeat(5 - done.stars)}</span>
        </p>
        {done.comment && <p className={s.center}>«{done.comment}»</p>}
      </section>
    )
  }
  return (
    <section className={s.card}>
      <h2 className={s.center}>كيف كان أكلك؟</h2>
      <div className={s.stars} role="group" aria-label="التقييم">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${n} من 5`} aria-pressed={n <= stars} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <div className={s.field}>
        <textarea
          rows={2}
          aria-label="تعليق"
          placeholder="بدك تحكيلنا إشي؟ (اختياري، بيوصل لصاحب المطعم بس)"
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>
      {error && (
        <p className={s.center} role="alert">
          {error}
        </p>
      )}
      <button type="button" className={cn(s.btn, s.primary)} disabled={stars === 0 || busy} onClick={send}>
        {busy ? 'عم نبعت…' : 'أرسل التقييم'}
      </button>
    </section>
  )
}
