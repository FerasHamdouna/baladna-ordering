import styles from './hero.module.css'
import { useSvgId } from './svgId'

const CONE = 'M8 66 C8 48 116 48 116 66 L96 266 C94 284 30 284 28 266 Z'
const DARK_SLICES = [86, 146, 206]
const LIGHT_SLICES = [116, 176, 236]
const CHAR_BITS = [
  { cx: 22, cy: 100, rx: 9, ry: 5 },
  { cx: 30, cy: 160, rx: 7, ry: 4 },
  { cx: 24, cy: 214, rx: 8, ry: 4.5 },
  { cx: 40, cy: 128, rx: 5, ry: 3 },
  { cx: 38, cy: 244, rx: 6, ry: 3.5 },
]

/** The alif of بلدنا drawn as a shawarma skewer (rod + meat cone). */
export function Spit() {
  const meatId = useSvgId('meat')
  const clipId = useSvgId('cone')

  return (
    <svg viewBox="0 0 124 340" aria-hidden="true">
      <defs>
        <linearGradient id={meatId} x1="0" x2="1">
          <stop offset="0" stopColor="#7A3F25" />
          <stop offset=".45" stopColor="#A65A33" />
          <stop offset=".8" stopColor="#C8743F" />
          <stop offset="1" stopColor="#E08A4E" />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={CONE} />
        </clipPath>
      </defs>

      <rect className={styles.rod} x="50" y="0" width="24" height="340" rx="12" />
      <rect className={styles.dark} x="18" y="44" width="88" height="14" rx="7" />
      <path d={CONE} fill={`url(#${meatId})`} />

      <g clipPath={`url(#${clipId})`}>
        {DARK_SLICES.map((y) => (
          <path key={y} className={styles.sliceDark} d={`M0 ${y} q31 10 62 0 t62 0`} />
        ))}
        {LIGHT_SLICES.map((y) => (
          <path key={y} className={styles.sliceLight} d={`M0 ${y} q31 9 62 0 t62 0`} />
        ))}
        {/* charred bits on the grill-facing side */}
        {CHAR_BITS.map((b) => (
          <ellipse key={b.cy} className={styles.char} {...b} />
        ))}
        {/* moving sheen = the cone turning */}
        <rect className={styles.sheen} x="0" y="40" width="16" height="260" rx="8" />
      </g>

      <rect className={styles.dark} x="30" y="290" width="64" height="10" rx="5" />
    </svg>
  )
}
