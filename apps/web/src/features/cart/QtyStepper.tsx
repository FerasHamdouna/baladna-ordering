'use client'

type Props = {
  value: number
  onChange: (qty: number) => void
  min?: number
  max: number
  /** Item name, for the buttons' accessible names. */
  label: string
}

/** − qty + with 44px targets. In RTL "+" sits on the right (start). */
export function QtyStepper({ value, onChange, min = 0, max, label }: Props) {
  const btn =
    'grid size-11 place-items-center rounded-xl text-brown transition hover:bg-peach disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-3 focus-visible:outline-brown'
  return (
    <div className="flex items-center rounded-2xl bg-cream p-0.5" role="group" aria-label={`كمية ${label}`}>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="زيادة"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      </button>
      <output className="min-w-7 text-center text-[17px] font-extrabold text-brown" aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={value === 1 && min === 0 ? 'حذف' : 'إنقاص'}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 12h14" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}
