import Link from 'next/link'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'ghost'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-orange text-white shadow-[var(--shadow-brand)] hover:bg-orange-600',
  ghost: 'border-[1.5px] border-line bg-white text-brown hover:border-orange',
}

type Props = ComponentProps<typeof Link> & {
  variant?: Variant
  /** Full width on phones, natural width from md up. */
  block?: boolean
}

export function ButtonLink({ variant = 'primary', block = false, className, ...props }: Props) {
  return (
    <Link
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2.5 rounded-[14px] px-[26px] py-[15px] text-[17px] font-extrabold transition',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown',
        VARIANTS[variant],
        block && 'flex-1 basis-full md:flex-none md:basis-auto',
        className,
      )}
      {...props}
    />
  )
}
