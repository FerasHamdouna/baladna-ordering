/** The shawarma skewer drawn on the star card (صاروخ شاورما). Decorative. */
export function SpitArt() {
  return (
    <svg viewBox="0 0 124 340" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="menu-star-meat" x1="0" x2="1">
          <stop offset="0" stopColor="#7A3F25" />
          <stop offset=".45" stopColor="#A65A33" />
          <stop offset=".8" stopColor="#C8743F" />
          <stop offset="1" stopColor="#E08A4E" />
        </linearGradient>
      </defs>
      <rect x="50" y="0" width="24" height="340" rx="12" fill="#FFF6EF" />
      <rect x="18" y="44" width="88" height="14" rx="7" fill="#3A241C" />
      <path d="M8 66 C8 48 116 48 116 66 L96 266 C94 284 30 284 28 266 Z" fill="url(#menu-star-meat)" />
      <g fill="none" strokeLinecap="round">
        <path d="M14 96 q48 12 96 0" stroke="#5E2F1B" strokeWidth="5" opacity=".5" />
        <path d="M18 146 q44 12 88 0" stroke="#F4A36B" strokeWidth="4" opacity=".5" />
        <path d="M22 196 q40 12 80 0" stroke="#5E2F1B" strokeWidth="5" opacity=".5" />
        <path d="M26 236 q36 10 72 0" stroke="#F4A36B" strokeWidth="4" opacity=".5" />
      </g>
      <rect x="30" y="290" width="64" height="10" rx="5" fill="#3A241C" />
    </svg>
  )
}
