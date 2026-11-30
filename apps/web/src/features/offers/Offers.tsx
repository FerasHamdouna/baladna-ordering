import type { HomeOffer } from '@baladna/shared'
import type { CSSProperties } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Countdown } from './Countdown'
import styles from './offers.module.css'

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

/**
 * «عروض اليوم»: coupon cards + a countdown to the soonest-ending offer. `offers` are the shown,
 * unexpired ones from `GET /home` (the owner manages them in the settings); none = no section.
 */
export function Offers({ offers }: { offers: HomeOffer[] }) {
  if (offers.length === 0) return null
  const soonest = offers
    .map((o) => o.endsAt)
    .filter((e): e is string => e !== null)
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0]

  return (
    <section id="offers" aria-labelledby="offers-title" className="scroll-mt-4 bg-white py-[clamp(56px,9vw,110px)]">
      <div className="page-wrap">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3.5">
          <SectionHeading id="offers-title" label="عروض بلدنا" title="عروض اليوم 🔥" />
          {soonest && (
            <p data-reveal className="flex flex-wrap items-center gap-2 font-bold">
              {offers.length > 1 ? 'أقرب عرض بينتهي بعد:' : 'العرض بينتهي بعد:'} <Countdown endsAt={soonest} />
            </p>
          )}
        </div>

        <ul className="grid gap-[18px] md:grid-cols-3">
          {offers.map((o, i) => (
            <li key={o.id} data-reveal style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
              <Coupon offer={o} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Coupon({ offer }: { offer: HomeOffer }) {
  const save = offer.oldPrice !== null ? offer.oldPrice - offer.price : 0
  return (
    <article className={`${styles.coupon} h-full`}>
      <div className="grid content-start gap-1.5 p-[18px]">
        <div className="flex items-start justify-between gap-3">
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[13px] font-extrabold">{offer.tag}</span>
          {offer.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- uploaded offer photo (API /media or cloud URL)
            <img
              src={offer.imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="-mb-6 size-16 shrink-0 rotate-3 rounded-2xl object-cover shadow-md ring-2 ring-white/70"
            />
          )}
        </div>
        <h3 className="font-display text-2xl leading-[1.15]">{offer.title}</h3>
        {offer.description && <p className="text-sm font-semibold text-[#FFE3D6]">{offer.description}</p>}
        <ButtonLink href={offer.href} variant="light" size="sm" className="mt-1.5 justify-self-start">
          اطلب العرض
        </ButtonLink>
      </div>
      <div className={styles.stub}>
        <small className="text-xs font-bold text-[#D9C6BA]">بس</small>
        <span className="font-display text-[34px] leading-none text-orange-400">{fmt(offer.price)}₪</span>
        {offer.oldPrice !== null && (
          <>
            <s className="text-[13px] font-bold text-[#A9958A]">
              <span className="sr-only">بدل </span>
              {fmt(offer.oldPrice)}₪
            </s>
            <small className="text-xs font-bold text-[#D9C6BA]">وفّر {fmt(save)}₪</small>
          </>
        )}
      </div>
    </article>
  )
}
