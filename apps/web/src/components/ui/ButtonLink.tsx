import Link from 'next/link'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'ghost' | 'dark' | 'light'
type Size = 'md' | 'sm'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-orange text-white shadow-[var(--shadow-brand)] hover:bg-orange-600',
  ghost: 'border-[1.5px] border-line bg-white text-brown hover:border-orange',
  dark: 'bg-brown-700 text-white hover:bg-brown',
  /** White button for orange backgrounds. */
  light: 'bg-white text-brown-700 hover:bg-cream-ink',
}

const SIZES: Record<Size, string> = {
  md: 'min-h-11 px-[26px] py-[15px] text-[17px]',
  sm: 'min-h-11 px-4 py-2.5 text-[15px]',
}

type Props = ComponentProps<typeof Link> & {
  variant?: Variant
  size?: Size
  /** Full width on phones, natural width from md up. */
  block?: boolean
}

export function ButtonLink({ variant = 'primary', size = 'md', block = false, className, ...props }: Props) {
  return (
    <Link
      className={cn(
        'inline-flex items-center justify-center gap-2.5 rounded-[14px] font-extrabold transition',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown',
        SIZES[size],
        VARIANTS[variant],
        block && 'flex-1 basis-full md:flex-none md:basis-auto',
        className,
      )}
      {...props}
    />
  )
}
