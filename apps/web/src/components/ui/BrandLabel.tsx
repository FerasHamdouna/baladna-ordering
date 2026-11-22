import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

const SIZES = {
  md: 'px-[22px] pt-2 pb-4 text-[clamp(13px,1.4vw,16px)]',
  // ≥ 18.66px bold counts as large text, so white on brand orange (3.5:1) passes WCAG AA.
  lg: 'px-6 pt-2 pb-[18px] text-xl',
}

/** The brand's pentagon / arrow section label from the printed menu. */
export function BrandLabel({
  children,
  className,
  size = 'md',
}: {
  children: ReactNode
  className?: string
  size?: keyof typeof SIZES
}) {
  return (
    <span
      className={cn(
        'inline-block rounded-md bg-orange font-extrabold text-white',
        '[clip-path:polygon(0_0,100%_0,100%_72%,50%_100%,0_72%)]',
        SIZES[size],
        className,
      )}
    >
      {children}
    </span>
  )
}
