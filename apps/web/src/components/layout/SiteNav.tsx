import Link from 'next/link'
import { NavLinks, type NavLink } from './NavLinks'

const LINKS: NavLink[] = [
  { href: '/', label: 'الرئيسية' },
  { href: '/menu', label: 'المنيو' },
  { href: '/order', label: 'اطلب للاستلام' },
  { href: '/track', label: 'تتبّع طلبي' },
  { href: '/contact', label: 'تواصل' },
]

export function SiteNav({ cartCount = 0 }: { cartCount?: number }) {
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

      <Link
        href="/cart"
        aria-label={`السلة (${cartCount})`}
        className="relative grid size-11 place-items-center rounded-xl border-[1.5px] border-line bg-white"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z" />
          <path d="M9 7V6a3 3 0 0 1 6 0v1" />
        </svg>
        {cartCount > 0 && (
          <span className="absolute -top-1.5 -left-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[11px] font-extrabold text-white">
            {cartCount}
          </span>
        )}
      </Link>
    </nav>
  )
}
