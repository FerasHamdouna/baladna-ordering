import { SiteFooter } from '@/components/layout/SiteFooter'
import { RevealOnScroll } from '@/components/ui/RevealOnScroll'
import { Hero } from '@/features/hero/Hero'
import { Offers } from '@/features/offers/Offers'
import { PaymentNote } from '@/features/payment/PaymentNote'
import { PhotoStrip } from '@/features/photos/PhotoStrip'
import { VisitUs } from '@/features/visit/VisitUs'

/** Home. Approved prototype: docs/mockups/home-v2.html */
export default function HomePage() {
  return (
    <>
      <Hero />
      <PhotoStrip />
      <Offers />
      <PaymentNote />
      <VisitUs />
      <SiteFooter />
      <RevealOnScroll />
    </>
  )
}
