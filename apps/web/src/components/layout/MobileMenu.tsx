'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { BrandMark } from '@/components/ui/BrandMark'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { cn } from '@/lib/cn'
import { RESTAURANT } from '@/lib/restaurant'
import styles from './MobileMenu.module.css'
import type { NavLink } from './NavLinks'

const CLOSE_MS = 300

/**
 * Phones only: orange ☰ button that opens a right-side drawer.
 * Closes on link click, ✕, backdrop click and Esc; body scroll is locked by
 * `html:has(dialog[open])` in globals.css; focus goes in and back to the button.
 */
export function MobileMenu({ links }: { links: NavLink[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)

  const show = () => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    setOpen(true)
    dialog.querySelector<HTMLAnchorElement>('[data-first]')?.focus()
  }

  const finishClose = () => {
    dialogRef.current?.close()
    setClosing(false)
    setOpen(false)
    // preventScroll: a link may be scrolling the page to its anchor right now.
    buttonRef.current?.focus({ preventScroll: true })
  }

  /** Animated close (✕, backdrop, Esc). Links close at once so the page can scroll to the anchor. */
  const close = (animate = true) => {
    if (!dialogRef.current?.open) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!animate || reduced) return finishClose()
    setClosing(true)
    setTimeout(finishClose, CLOSE_MS)
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={show}
        aria-label="القائمة"
        aria-expanded={open}
        aria-controls="mobile-menu"
        className="grid size-11 cursor-pointer place-content-center gap-[5px] rounded-xl bg-orange focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown md:hidden"
      >
        <span className="block h-[2.5px] w-5 rounded-sm bg-white" />
        <span className="ms-auto block h-[2.5px] w-3.5 rounded-sm bg-white" />
        <span className="block h-[2.5px] w-5 rounded-sm bg-white" />
      </button>

      <dialog
        ref={dialogRef}
        id="mobile-menu"
        aria-label="القائمة"
        className={cn(styles.drawer, closing && styles.closing)}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
        // Clicks on the dialog element itself (not its content) are on the backdrop.
        onClick={(e) => e.target === e.currentTarget && close()}
        onClose={() => setOpen(false)}
      >
        <div className="flex items-center justify-between">
          <Link
            href="/"
            onClick={() => close(false)}
            className="flex items-center gap-2.5 text-lg font-extrabold text-white"
          >
            <BrandMark />
            بلدنا
          </Link>
          <button
            type="button"
            onClick={() => close()}
            aria-label="إغلاق القائمة"
            className="size-11 cursor-pointer rounded-xl border-[1.5px] border-white/20 text-lg text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange"
          >
            ✕
          </button>
        </div>

        {/* The stagger animation replays each time the dialog goes from display:none to open. */}
        <ol className={styles.links}>
          {links.map((l, i) => (
            <li key={l.href}>
              <Link
                href={l.href}
                data-first={i === 0 || undefined}
                onClick={() => close(false)}
                className="focus-visible:text-orange-400 focus-visible:outline-none"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ol>

        <ButtonLink href="/menu" onClick={() => close(false)} className="w-full">
          شوف المنيو واطلب ‹
        </ButtonLink>

        <ul className="flex gap-2 text-center text-sm font-extrabold">
          {[
            { href: RESTAURANT.whatsappHref, label: 'واتساب' },
            { href: RESTAURANT.phoneHref, label: 'اتصال' },
            { href: RESTAURANT.instagramHref, label: 'إنستغرام' },
          ].map((c) => (
            <li key={c.label} className="flex-1">
              <a href={c.href} className="block rounded-xl border-[1.5px] border-white/20 px-1.5 py-[11px]">
                {c.label}
              </a>
            </li>
          ))}
        </ul>

        <p className="mt-auto font-display text-[26px] text-orange">{RESTAURANT.tagline}</p>
      </dialog>
    </>
  )
}
