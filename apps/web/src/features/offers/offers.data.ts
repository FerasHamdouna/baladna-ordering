/**
 * Home-page offers.
 *
 * SAMPLE CONTENT: names, prices and end times are design placeholders. The
 * restaurant will manage offers from the admin screen; until then edit here.
 */
export type Offer = {
  id: string
  /** Small tag on the coupon, e.g. «عرض اليوم». */
  kind: string
  title: string
  description: string
  price: number
  oldPrice: number
  /** Overrides the default «وفّر X₪» line. */
  saveLabel?: string
  /** ISO date-time with offset; the countdown runs to the earliest one. */
  endsAt: string
  href: string
}

export const OFFERS: Offer[] = [
  {
    id: 'shawarma-meal',
    kind: 'عرض اليوم',
    title: 'وجبة شاورما لشخص',
    description: 'ساندويش + بطاطا + ثومية + مشروب',
    price: 30,
    oldPrice: 37,
    endsAt: '2026-11-29T23:59:00+02:00',
    href: '/menu',
  },
  {
    id: 'crispy-family',
    kind: 'للعيلة',
    title: 'وجبة كرسبي عائلي',
    description: 'الجمعة والسبت فقط',
    price: 120,
    oldPrice: 135,
    endsAt: '2026-12-05T23:59:00+02:00',
    href: '/menu',
  },
  {
    id: 'farshouha-thursday',
    kind: 'كل خميس',
    title: 'خميس الفرشوحة',
    description: 'فرشوحة دبل الدبل بسعر خاص',
    price: 24,
    oldPrice: 27,
    saveLabel: '-11%',
    endsAt: '2026-12-03T23:59:00+02:00',
    href: '/menu',
  },
]
