import Link from 'next/link'
import { CartNavButton } from './CartNavButton'
import { NavLinks, type NavLink } from './NavLinks'

const LINKS: NavLink[] = [
  { href: '/', label: 'الرئيسية' },
  { href: '/menu', label: 'المنيو' },
  { href: '/order', label: 'اطلب للاستلام' },
  { href: '/track', label: 'تتبّع طلبي' },
  { href: '/contact', label: 'تواصل' },
]

export function SiteNav() {
  return (
    <nav className="relative z-10 flex items-center justify-between px-4 py-[18px] md:px-[clamp(16px,4vw,56px)]">
      <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold text-brown">
        {/* TODO: replace with the original "b + fork & spoon" SVG logo */}
        <span className="grid size-10 place-items-center rounded-full bg-orange" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M7 2.5v19" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
            <circle cx="13.2" cy="14.6" r="6.3" stroke="#fff" strokeWidth="3.4" />
          </svg>
        </span>
        بلدنا
      </Link>

      <NavLinks links={LINKS} />

      <CartNavButton />
    </nav>
  )
}
