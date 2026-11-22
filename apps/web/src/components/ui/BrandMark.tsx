/** The round "b" mark. TODO: replace with the original "b + fork & spoon" SVG logo. */
export function BrandGlyph({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 2.5v19" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="13.2" cy="14.6" r="6.3" stroke="#fff" strokeWidth="3.4" />
    </svg>
  )
}

/** Orange circle + glyph, as used next to «بلدنا» in the nav and menu drawer. */
export function BrandMark() {
  return (
    <span className="grid size-10 place-items-center rounded-full bg-orange" aria-hidden="true">
      <BrandGlyph />
    </span>
  )
}
