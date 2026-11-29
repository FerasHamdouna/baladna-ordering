import Link from 'next/link'
import { BrandMark } from '@/components/ui/BrandMark'
import { CartNavButton } from './CartNavButton'
import { HiddenStaffEntry } from './HiddenStaffEntry'
import { MobileMenu } from './MobileMenu'
import { NavLinks, type NavLink } from './NavLinks'

const LINKS: NavLink[] = [
  { href: '/', label: 'الرئيسية' },
  { href: '/menu', label: 'المنيو' },
  { href: '/#offers', label: 'العروض' },
  { href: '/#pay', label: 'طرق الدفع' },
  { href: '/#visit', label: 'زورونا' },
  { href: '/track', label: 'تتبّع طلبي' },
]

export function SiteNav() {
  return (
    <nav className="relative z-10 flex items-center justify-between px-4 py-[18px] md:px-[clamp(16px,4vw,56px)]">
      {/* Also the staff door: 5 quick taps → PIN screen. */}
      <HiddenStaffEntry>
        <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold text-brown">
          <BrandMark />
          بلدنا
        </Link>
      </HiddenStaffEntry>

      <NavLinks links={LINKS} />

      <div className="flex items-center gap-2">
        <CartNavButton />
        <MobileMenu links={LINKS} />
      </div>
    </nav>
  )
}
