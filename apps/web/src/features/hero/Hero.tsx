import { BrandLabel } from '@/components/ui/BrandLabel'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { Chip } from '@/components/ui/Chip'
import { Sticker } from '@/components/ui/Sticker'
import { Grill } from './Grill'
import { BACK_TAPE, FRONT_TAPE, SERVICE_CHIPS } from './hero.data'
import styles from './hero.module.css'
import { Spit } from './Spit'
import { Tapes } from './Tapes'

/** Home hero. Approved mockup: docs/mockups/hero-v5-variants.html?v=2 */
export function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className="mx-auto grid max-w-[1320px] items-center gap-x-[clamp(24px,4vw,56px)] gap-y-7 px-4 pt-5 pb-9 md:grid-cols-[1fr_1.15fr] md:px-[clamp(16px,4vw,56px)] md:pt-[clamp(20px,5vh,60px)] md:pb-[clamp(36px,6vh,64px)]">
        <HeroText />
        <HeroCard />
      </div>
      <Tapes front={FRONT_TAPE} back={BACK_TAPE} />
    </section>
  )
}

/** Right column in RTL: label, tagline, intro, CTAs, service chips. */
function HeroText() {
  return (
    <div className="order-2 grid justify-items-center gap-5 text-center md:order-1 md:justify-items-start md:text-start">
      <BrandLabel className={styles.enter}>شاورما طازة كل يوم</BrandLabel>

      <p
        className={`${styles.enter} font-display text-[44px] leading-[1.05] text-brown [animation-delay:.1s] md:text-[clamp(40px,5.4vw,84px)]`}
        aria-label="الطعم على أصوله"
      >
        الطعم على أصولـــه
      </p>

      <p
        className={`${styles.enter} max-w-[34ch] text-[clamp(15px,1.5vw,19px)] leading-[1.7] font-medium text-muted [animation-delay:.2s]`}
      >
        شاورما، كريسبي، ومأكولات شرقية من مطبخ بلدنا في غزة. اطلب من طاولتك أو جهّز طلبك من البيت واستلمه سخن.
      </p>

      <div
        className={`${styles.enter} flex w-full flex-wrap justify-center gap-3 [animation-delay:.3s] md:w-auto md:justify-start`}
      >
        <ButtonLink href="/menu" block>
          اطلب الآن
          <ChevronIcon />
        </ButtonLink>
        <ButtonLink href="/scan" variant="ghost" block>
          <QrIcon />
          امسح QR الطاولة
        </ButtonLink>
      </div>

      <ul className={`${styles.enter} flex flex-wrap justify-center gap-2 [animation-delay:.4s] md:justify-start`}>
        {SERVICE_CHIPS.map((c) => (
          <li key={c}>
            <Chip>{c}</Chip>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Left column in RTL: the orange card with the بلدنا lockup and stickers. */
function HeroCard() {
  return (
    <div className={`${styles.card} order-1 md:order-2`}>
      <Sticker position={{ top: '-4%', right: '6%' }} rotate={-10} delay={1.6}>
        طازة!
      </Sticker>
      <Sticker position={{ bottom: '-5%', right: '10%' }} rotate={6} delay={1.8} tone="white">
        سخنة من الصاج
      </Sticker>
      <Sticker position={{ top: '-4%', left: '8%' }} rotate={-6} delay={2} tone="brown">
        + ثومية
      </Sticker>

      <h1 id="hero-title" className={styles.lockup} aria-label="بلدنا">
        {/* "بلدن" + tatweel = the long kashida between ن and ا */}
        <span className={styles.word} aria-hidden="true">
          بلدنـــــ
        </span>
        {/* ا = the skewer */}
        <span className={styles.spit}>
          <Spit />
        </span>
        <span className={styles.grill}>
          <Grill />
        </span>
      </h1>
    </div>
  )
}

function ChevronIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 5l-7 7 7 7" />
    </svg>
  )
}

function QrIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <path d="M14 14h3v3M21 14v.01M14 21h7v-4" />
    </svg>
  )
}
