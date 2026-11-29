import Link from 'next/link'
import { RESTAURANT } from '@/lib/restaurant'
import { HiddenStaffEntry } from './HiddenStaffEntry'

const COLUMNS = [
  {
    title: 'الموقع',
    links: [
      { href: '/menu', label: 'المنيو' },
      { href: '/#offers', label: 'العروض' },
      { href: '/order', label: 'اطلب للاستلام' },
      { href: '/track', label: 'تتبّع طلبي' },
    ],
  },
  {
    title: 'معلومات',
    links: [
      { href: '/#pay', label: 'طرق الدفع' },
      { href: '/#visit', label: 'زورونا' },
      { href: '/#visit', label: 'ساعات الدوام' },
    ],
  },
]

/** Dark footer: big wordmark, link columns, social buttons, copyright. */
export function SiteFooter() {
  return (
    <footer className="overflow-hidden bg-brown-700 pt-12 text-[#E9DCD3]">
      <div className="page-wrap grid grid-cols-2 gap-7 pb-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-full md:col-span-1">
          <p className="font-display text-[clamp(64px,9vw,140px)] leading-[0.9] text-orange" aria-label="بلدنا">
            بلدنـــا
          </p>
          <p className="mt-2.5 font-semibold text-[#CDBCB1]">
            {RESTAURANT.name} · {RESTAURANT.tagline}
            <br />
            للمأكولات الشرقية والغربية
          </p>
          <ul className="mt-3.5 flex gap-2.5">
            <Social href={RESTAURANT.instagramHref} label="إنستغرام">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1" fill="#fff" />
              </svg>
            </Social>
            <Social href={RESTAURANT.facebookHref} label="فيسبوك">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff">
                <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v6h4v-6h3l1-4h-4V8Z" />
              </svg>
            </Social>
            <Social href={RESTAURANT.whatsappHref} label="واتساب">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                <path d="M4 20l1.4-4A8 8 0 1 1 8 18.6Z" />
              </svg>
            </Social>
          </ul>
        </div>

        {COLUMNS.map((col) => (
          <FooterColumn key={col.title} title={col.title}>
            {col.links.map((l) => (
              <li key={l.label}>
                <Link href={l.href} className="hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </FooterColumn>
        ))}

        <FooterColumn title="تواصل">
          <li>
            <a href={RESTAURANT.phoneHref} dir="ltr" className="hover:text-white">
              {RESTAURANT.phone}
            </a>
          </li>
          <li>
            <a href={RESTAURANT.instagramHref} dir="ltr" className="hover:text-white">
              {RESTAURANT.instagramHandle}
            </a>
          </li>
          <li>
            <Link href="/#visit" className="hover:text-white">
              {RESTAURANT.shortAddress}
            </Link>
          </li>
        </FooterColumn>
      </div>

      <div className="page-wrap">
        <div className="flex flex-wrap justify-between gap-3 border-t border-white/10 py-3.5 text-[13px] font-semibold text-[#A9958A]">
          {/* Staff doors: 5 quick taps on the copyright → cashier, on the tagline → owner settings. */}
          <HiddenStaffEntry to="cashier">© 2026 {RESTAURANT.name}</HiddenStaffEntry>
          <HiddenStaffEntry to="admin">صُنع في غزة بحب</HiddenStaffEntry>
        </div>
      </div>
    </footer>
  )
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-3 text-base font-extrabold text-white">{title}</h2>
      <ul className="grid gap-[9px] font-semibold text-[#CDBCB1]">{children}</ul>
    </div>
  )
}

function Social({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <li>
      <a
        href={href}
        aria-label={label}
        className="grid size-[42px] place-items-center rounded-xl bg-white/10 transition hover:bg-white/20 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange"
      >
        {children}
      </a>
    </li>
  )
}
