import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** The brand's pentagon / arrow section label from the printed menu. */
export function BrandLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-block rounded-md bg-orange px-[22px] pt-2 pb-4 text-[clamp(13px,1.4vw,16px)] font-extrabold text-white',
        '[clip-path:polygon(0_0,100%_0,100%_72%,50%_100%,0_72%)]',
        className,
      )}
    >
      {children}
    </span>
  )
}
