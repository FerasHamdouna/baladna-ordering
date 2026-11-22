import type { CSSProperties, ReactNode } from 'react'
import { BrandGlyph } from '@/components/ui/BrandMark'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { RESTAURANT } from '@/lib/restaurant'
import styles from './visit.module.css'

const delay = (s: number) => ({ '--d': `${s}s` }) as CSSProperties

/** «زورونا»: address, hours, phone, contact buttons and a drawn map. */
export function VisitUs() {
  return (
    <section id="visit" aria-labelledby="visit-title" className="scroll-mt-4 bg-white py-[clamp(56px,9vw,110px)]">
      <div className="page-wrap">
        <SectionHeading id="visit-title" label="زورونا" title="بنستناكم ببلدنا" className="mb-[clamp(24px,4vw,44px)]" />

        <div className="grid items-stretch gap-6 md:grid-cols-[1fr_1.1fr]">
          <div className="grid content-start gap-3.5">
            <InfoRow icon={<PinIcon />} title="العنوان">
              <span>{RESTAURANT.address}</span>
            </InfoRow>
            <InfoRow icon={<ClockIcon />} title="ساعات الدوام" style={delay(0.08)}>
              {/* TODO: compute open/closed from opening hours in settings. */}
              <span className="inline-flex items-center gap-2 font-extrabold text-[#1F7A3A]">
                <i className={styles.openDot} aria-hidden="true" />
                مفتوح الآن
              </span>
              <br />
              <span>(الساعات الحقيقية بانتظار تأكيد المطعم)</span>
            </InfoRow>
            <InfoRow icon={<PhoneIcon />} title="للطلب والحجز" style={delay(0.16)}>
              <a href={RESTAURANT.phoneHref} dir="ltr" className="hover:text-orange-600">
                {RESTAURANT.phone}
              </a>
              <br />
              <span>متوفر خدمة التوصيل (بانتظار التأكيد)</span>
            </InfoRow>
            <div data-reveal style={delay(0.24)} className="flex flex-wrap gap-2.5">
              <ButtonLink href={RESTAURANT.whatsappHref}>واتساب</ButtonLink>
              <ButtonLink href={RESTAURANT.phoneHref} variant="dark">
                اتصل فينا
              </ButtonLink>
            </div>
          </div>

          <div
            data-reveal
            style={delay(0.1)}
            className="relative min-h-[340px] overflow-hidden rounded-[28px] border-[1.5px] border-line bg-peach"
          >
            <DrawnMap />
            <div className={styles.pin} aria-hidden="true">
              <span className="rounded-xl bg-brown-700 px-3 py-2 text-sm font-extrabold whitespace-nowrap text-white">
                مطعم بلدنا
              </span>
              <span className={styles.drop}>
                <span>
                  <BrandGlyph size={22} />
                </span>
              </span>
            </div>
            <ButtonLink href={RESTAURANT.mapsHref} variant="ghost" size="sm" className="absolute bottom-3.5 left-3.5">
              افتح بالخرائط ↗
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  )
}

function InfoRow({
  icon,
  title,
  children,
  style,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      data-reveal
      style={style}
      className="flex items-start gap-3.5 rounded-[18px] border-[1.5px] border-line bg-white p-4 leading-normal font-medium text-muted"
    >
      <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-peach text-orange-600">{icon}</span>
      <div>
        <b className="mb-0.5 block font-extrabold text-brown">{title}</b>
        {children}
      </div>
    </div>
  )
}

/** Illustrative streets, not a real map. */
function DrawnMap() {
  return (
    <svg
      viewBox="0 0 600 400"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
      role="img"
      aria-label="خريطة توضيحية لموقع المطعم"
    >
      <rect width="600" height="400" fill="#FBE3D3" />
      <g stroke="#fff" strokeLinecap="round">
        <path d="M-20 120 L640 60" strokeWidth="26" />
        <path d="M-20 300 L640 250" strokeWidth="20" />
        <path d="M180 -20 L260 420" strokeWidth="22" />
        <path d="M430 -20 L390 420" strokeWidth="16" />
      </g>
      <g fill="#F6D2BC">
        <rect x="40" y="150" width="110" height="80" rx="10" />
        <rect x="300" y="110" width="70" height="110" rx="10" />
        <rect x="460" y="120" width="110" height="90" rx="10" />
        <rect x="60" y="320" width="90" height="60" rx="10" />
        <rect x="460" y="290" width="100" height="80" rx="10" />
      </g>
    </svg>
  )
}

const iconProps = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  'aria-hidden': true,
}

function PinIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

function PhoneIcon() {
  return (
    <svg {...iconProps}>
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  )
}
