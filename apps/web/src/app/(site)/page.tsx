import { SiteFooter } from '@/components/layout/SiteFooter'
import { RevealOnScroll } from '@/components/ui/RevealOnScroll'
import { Hero } from '@/features/hero/Hero'
import { getHomeContent } from '@/features/home/home.source'
import { Offers } from '@/features/offers/Offers'
import { PaymentNote } from '@/features/payment/PaymentNote'
import { PhotoStrip } from '@/features/photos/PhotoStrip'
import { VisitUs } from '@/features/visit/VisitUs'

/**
 * Home. Approved prototype: docs/mockups/home-v2.html. The owner picks which sections show and
 * manages the offers and kitchen photos in the settings (`GET /home`, read on every request).
 */
export default async function HomePage() {
  const { sections, offers, photos } = await getHomeContent()
  return (
    <>
      <Hero />
      {sections.photos && <PhotoStrip photos={photos} />}
      {sections.offers && <Offers offers={offers} />}
      {sections.payment && <PaymentNote />}
      {sections.visit && <VisitUs />}
      <SiteFooter />
      <RevealOnScroll />
    </>
  )
}
