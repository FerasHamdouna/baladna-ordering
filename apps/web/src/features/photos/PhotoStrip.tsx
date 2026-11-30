import { HOME_PHOTOS_MIN, type HomePhoto } from '@baladna/shared'
import Image from 'next/image'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { RESTAURANT } from '@/lib/restaurant'
import styles from './photos.module.css'

/**
 * «من مطبخنا»: auto-scrolling strip of small tilted photos + the Instagram line. The owner manages
 * the photos in the settings; with fewer than HOME_PHOTOS_MIN the strip would look empty, so the
 * section is left out.
 */
export function PhotoStrip({ photos }: { photos: HomePhoto[] }) {
  if (photos.length < HOME_PHOTOS_MIN) return null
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
          {photos.map((p) => (
            <Photo key={p.id} photo={p} />
          ))}
          {/* second copy for the seamless loop */}
          {photos.map((p) => (
            <Photo key={`dup-${p.id}`} photo={p} hidden />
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

function Photo({ photo, hidden = false }: { photo: HomePhoto; hidden?: boolean }) {
  const alt = hidden ? '' : photo.alt
  return (
    <li className={styles.photo} aria-hidden={hidden || undefined}>
      {photo.imageUrl.startsWith('/images/') ? (
        <Image src={photo.imageUrl} alt={alt} fill sizes="220px" className="object-cover" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded photo (API /media or cloud URL), already 800 px
        <img
          src={photo.imageUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </li>
  )
}
