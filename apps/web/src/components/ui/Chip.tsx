import type { ReactNode } from 'react'

/** Small rounded pill with an orange dot. */
export function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-[7px] rounded-full border border-line bg-white px-3.5 py-[7px] text-sm font-bold">
      <i className="size-2 rounded-full bg-orange" aria-hidden="true" />
      {children}
    </span>
  )
}
