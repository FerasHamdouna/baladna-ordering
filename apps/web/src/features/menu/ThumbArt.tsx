import type { ThumbArt as Art } from './menu.data'

/** Simple brand line-art (dark brown strokes) used as the item thumbnail placeholder. */
export function ThumbArt({ art }: { art: Art }) {
  return (
    <svg
      viewBox="0 0 48 48"
      width="44"
      height="44"
      fill="none"
      stroke="var(--color-brown-700)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[art]}
    </svg>
  )
}

const PATHS: Record<Art, React.ReactNode> = {
  wrap: (
    <>
      <path d="M14 21c0-8 4.5-13 10-13s10 5 10 13" fill="#fff" />
      <path d="M17 17c2-2 4 0 7-2s5 0 7-1" />
      <path d="M12 21h24l-4 21H16z" fill="var(--color-cream-ink)" />
      <path d="M14 28h20M24 21v21" />
    </>
  ),
  crispy: (
    <>
      <path d="M30 10c6 0 9 6 7 11s-7 6-11 5l-9 9" fill="var(--color-cream-ink)" />
      <path d="M17 35a3 3 0 1 1-4 4 3 3 0 1 1-4-4 3 3 0 1 1 4-4l4 4" />
      <path d="M27 15l2 2M32 18l1 2" />
    </>
  ),
  plate: (
    <>
      <ellipse cx="24" cy="30" rx="18" ry="7" fill="var(--color-cream-ink)" />
      <path d="M12 28c2-8 8-12 12-12s10 4 12 12" />
      <path d="M24 12v4M18 22l2 2M28 22l2-2" />
    </>
  ),
  cup: (
    <>
      <path d="M14 16h20l-3 26H17z" fill="var(--color-cream-ink)" />
      <path d="M12 16h24M27 16l4-10 5 1M16 26h16" />
    </>
  ),
  cake: (
    <>
      <path d="M10 26h28v14H10z" fill="var(--color-cream-ink)" />
      <path d="M10 32c4 3 7-3 10 0s7 3 10 0 6-3 8 0M24 26v-8M24 12c-2 2-2 4 0 5 2-1 2-3 0-5z" />
    </>
  ),
  pizza: (
    <>
      <path d="M24 42 8 12c10-5 22-5 32 0z" fill="var(--color-cream-ink)" />
      <path d="M10 17c9-4 19-4 28 0" />
      <circle cx="22" cy="23" r="2.4" />
      <circle cx="28" cy="31" r="2" />
    </>
  ),
  salad: (
    <>
      <path d="M8 24h32c0 9-7 16-16 16S8 33 8 24z" fill="var(--color-cream-ink)" />
      <path d="M14 24c0-6 4-9 8-9M22 24c1-7 6-10 11-8M30 24c1-3 3-5 6-5" />
    </>
  ),
}
