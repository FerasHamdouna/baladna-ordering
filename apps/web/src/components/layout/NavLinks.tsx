'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/cn'

export type NavLink = { href: string; label: string }

/** Desktop nav links; the active one follows the current route. */
export function NavLinks({ links }: { links: NavLink[] }) {
  const pathname = usePathname()
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  return (
    <ul className="hidden gap-7 text-[15px] font-bold md:flex">
      {links.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            aria-current={isActive(l.href) ? 'page' : undefined}
            className={cn(isActive(l.href) ? 'text-orange' : 'text-brown hover:text-orange')}
          >
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  )
}
