import type { CSSProperties } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Countdown } from './Countdown'
import { OFFERS, type Offer } from './offers.data'
import styles from './offers.module.css'

/** «عروض اليوم»: coupon cards + a countdown to the soonest-ending offer. */
export function Offers() {
  const soonest = OFFERS.reduce((a, b) => (Date.parse(b.endsAt) < Date.parse(a.endsAt) ? b : a))

  return (
    <section id="offers" aria-labelledby="offers-title" className="scroll-mt-4 bg-white py-[clamp(56px,9vw,110px)]">
      <div className="page-wrap">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3.5">
          <SectionHeading id="offers-title" label="عروض بلدنا" title="عروض اليوم 🔥" />
          <p data-reveal className="flex flex-wrap items-center gap-2 font-bold">
            ينتهي عرض اليوم بعد: <Countdown endsAt={soonest.endsAt} />
          </p>
        </div>

        <ul className="grid gap-[18px] md:grid-cols-3">
          {OFFERS.map((o, i) => (
            <li key={o.id} data-reveal style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
              <Coupon offer={o} />
            </li>
          ))}
        </ul>

        <p className="mt-3.5 text-[13px] font-semibold text-muted">
          * أسعار ومحتوى العروض أمثلة للتصميم، والمطعم بيحددها من لوحة الإدارة.
        </p>
      </div>
    </section>
  )
}

function Coupon({ offer }: { offer: Offer }) {
  const save = offer.saveLabel ?? `وفّر ${offer.oldPrice - offer.price}₪`
  return (
    <article className={`${styles.coupon} h-full`}>
      <div className="grid content-start gap-1.5 p-[18px]">
        <span className="justify-self-start rounded-full bg-white/20 px-2.5 py-0.5 text-[13px] font-extrabold">
          {offer.kind}
        </span>
        <h3 className="font-display text-2xl leading-[1.15]">{offer.title}</h3>
        <p className="text-sm font-semibold text-[#FFE3D6]">{offer.description}</p>
        <ButtonLink href={offer.href} variant="light" size="sm" className="mt-1.5 justify-self-start">
          اطلب العرض
        </ButtonLink>
      </div>
      <div className={styles.stub}>
        <small className="text-xs font-bold text-[#D9C6BA]">بس</small>
        <span className="font-display text-[34px] leading-none text-orange-400">{offer.price}₪</span>
        <s className="text-[13px] font-bold text-[#A9958A]">
          <span className="sr-only">بدل </span>
          {offer.oldPrice}₪
        </s>
        <small className="text-xs font-bold text-[#D9C6BA]">{save}</small>
      </div>
    </article>
  )
}
