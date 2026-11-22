import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { BrandLabel } from './BrandLabel'

/** Pentagon label + big display heading, used at the top of home sections. */
export function SectionHeading({
  label,
  title,
  id,
  className,
}: {
  label: string
  title: ReactNode
  id?: string
  className?: string
}) {
  return (
    <div data-reveal className={cn('grid justify-items-start gap-3.5', className)}>
      <BrandLabel>{label}</BrandLabel>
      <h2 id={id} className="font-display text-[clamp(34px,4.6vw,64px)] leading-[1.1] text-brown">
        {title}
      </h2>
    </div>
  )
}
