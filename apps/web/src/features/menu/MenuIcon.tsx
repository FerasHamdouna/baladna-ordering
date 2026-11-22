/**
 * Brand line icons (64×64 grid) used for tabs, section titles and item placeholders until items get
 * photos. Stroke is `currentColor`; the filled body uses `--ic-fill` (white by default).
 */
export type IconName = keyof typeof PATHS

type Props = { name: IconName; className?: string; strokeWidth?: number }

export function MenuIcon({ name, className, strokeWidth = 3.1 }: Props) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}

export const isIconName = (v: string): v is IconName => v in PATHS

const F = 'var(--ic-fill, #fff)'

const PATHS = {
  shawarma: (
    <>
      <path d="M32 4v56" />
      <path d="M16 14c0-4 32-4 32 0l-5 30c-1 4-21 4-22 0z" fill={F} />
      <path d="M18 22h28M20 30h24M22 38h20" />
    </>
  ),
  lamb: (
    <>
      <path d="M14 40c-6-4-6-14 2-16 0-8 10-12 16-6 6-6 16-2 16 6 8 2 8 12 2 16" fill={F} />
      <path d="M20 40v14M44 40v14M18 40h28" />
    </>
  ),
  wrap: (
    <>
      <path d="M10 46 L40 10 C48 4 60 16 54 24 L18 54 C12 58 6 52 10 46Z" fill={F} />
      <path d="M22 36 l10 10M30 28 l10 10" />
    </>
  ),
  burger: (
    <>
      <path d="M10 28c0-12 44-12 44 0z" fill={F} />
      <path d="M8 36h48M10 44h44c0 6-4 8-8 8H18c-4 0-8-2-8-8Z" />
    </>
  ),
  pie: (
    <>
      <path d="M6 40 32 14l26 26z" fill={F} />
      <path d="M6 40h52v8H6z" />
    </>
  ),
  roll: (
    <>
      <rect x="8" y="22" width="48" height="20" rx="10" fill={F} />
      <path d="M20 22v20M32 22v20M44 22v20" />
    </>
  ),
  crispy: (
    <>
      <path d="M38 8c12 0 20 10 16 22-3 9-13 12-20 10L20 52a5 5 0 1 1-8-6l12-12c-3-8 1-26 14-26Z" fill={F} />
      <path d="M36 18l2 3M44 16l1 3M46 26l3 1" />
    </>
  ),
  plate: (
    <>
      <circle cx="32" cy="34" r="22" fill={F} />
      <circle cx="32" cy="34" r="13" />
      <path d="M8 8v16M4 8v8a4 4 0 0 0 8 0V8M56 8c-4 0-6 6-6 12h6v20" />
    </>
  ),
  pot: (
    <>
      <path d="M8 28h48l-4 22c-1 4-4 6-8 6H20c-4 0-7-2-8-6z" fill={F} />
      <path d="M4 28h56M24 20c0-4 4-4 4-8M36 20c0-4 4-4 4-8" />
    </>
  ),
  grill: (
    <>
      <path d="M8 26h48c0 14-10 22-24 22S8 40 8 26Z" fill={F} />
      <path d="M20 48l-6 10M44 48l6 10M22 18c0-4 4-4 4-8M32 18c0-4 4-4 4-8M42 18c0-4 4-4 4-8" />
    </>
  ),
  pizza: (
    <>
      <path d="M32 58 6 12c16-8 36-8 52 0z" fill={F} />
      <circle cx="26" cy="24" r="3" />
      <circle cx="38" cy="30" r="3" />
      <circle cx="31" cy="40" r="3" />
    </>
  ),
  salad: (
    <>
      <path d="M6 30h52c0 14-12 24-26 24S6 44 6 30Z" fill={F} />
      <path d="M18 30c0-8 6-12 12-10M30 30c2-10 12-12 18-6M42 30c0-4 6-6 8-2" />
    </>
  ),
  cake: (
    <>
      <path d="M10 34h44v20H10z" fill={F} />
      <path d="M10 42c6 4 10-4 16 0s10-4 16 0 8-4 12 0M18 34v-8M32 34v-8M46 34v-8M18 20v-2M32 20v-2M46 20v-2" />
    </>
  ),
  box: (
    <>
      <path d="M8 24h48v30H8z" fill={F} />
      <path d="M8 24l6-12h36l6 12M32 12v42M24 18h16" />
    </>
  ),
  drink: (
    <>
      <path d="M18 16h28l-4 42H22z" fill={F} />
      <path d="M34 16l6-10M20 30h24" />
    </>
  ),
}
