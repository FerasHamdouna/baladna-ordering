import Image from 'next/image'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { RESTAURANT } from '@/lib/restaurant'
import { KITCHEN_PHOTOS, type KitchenPhoto } from './photos.data'
import styles from './photos.module.css'

/** «من مطبخنا»: auto-scrolling strip of small tilted photos + the Instagram line. */
export function PhotoStrip() {
  return (
    <section
      id="photos"
      aria-labelledby="photos-title"
      className="scroll-mt-4 pt-[clamp(56px,9vw,110px)] pb-[clamp(40px,6vw,70px)]"
    >
      <div className="page-wrap">
        <SectionHeading
          id="photos-title"
          label="من مطبخنا"
          title="هيك بنشتغل كل يوم"
          className="mb-[clamp(24px,4vw,44px)]"
        />
      </div>

      <div className={styles.strip}>
        <ul className={styles.track}>
          {KITCHEN_PHOTOS.map((p) => (
            <Photo key={p.label} photo={p} />
          ))}
          {/* second copy for the seamless loop */}
          {KITCHEN_PHOTOS.map((p) => (
            <Photo key={`dup-${p.label}`} photo={p} hidden />
          ))}
        </ul>
      </div>

      <div className="page-wrap">
        <div
          data-reveal
          className="mt-[18px] flex flex-wrap items-center justify-between gap-3 font-semibold text-muted"
        >
          <span>بدك تشوف أكثر؟ كل يوم بننزل فيديوهات جديدة</span>
          <ButtonLink href={RESTAURANT.instagramHref} variant="ghost" size="sm" dir="rtl">
            تابعنا على إنستغرام <span dir="ltr">{RESTAURANT.instagramHandle}</span>
          </ButtonLink>
        </div>
      </div>
    </section>
  )
}

function Photo({ photo, hidden = false }: { photo: KitchenPhoto; hidden?: boolean }) {
  return (
    <li className={styles.photo} aria-hidden={hidden || undefined}>
      {photo.src ? (
        <Image
          src={photo.src}
          alt={hidden ? '' : (photo.alt ?? photo.label)}
          fill
          sizes="220px"
          className="object-cover"
        />
      ) : (
        <div className={styles.slot}>
          <CameraIcon />
          {photo.label}
        </div>
      )}
    </li>
  )
}

function CameraIcon() {
  return (
    <svg
      width="26"
      height="22"
      viewBox="0 0 24 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="1" y="4" width="22" height="15" rx="3" />
      <path d="M8 4l2-3h4l2 3" />
      <circle cx="12" cy="11.5" r="4" />
    </svg>
  )
}
