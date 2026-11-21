import styles from './hero.module.css'
import { useSvgId } from './svgId'

const PANELS_Y = [24, 116, 208]
const WAVES = ['M118 70 q8 10 0 20 t0 20', 'M120 150 q8 10 0 20 t0 20', 'M118 230 q8 10 0 20 t0 20']

/** Vertical shawarma grill with three glowing burner panels. */
export function Grill() {
  const glowId = useSvgId('glow')
  const meshId = useSvgId('mesh')
  const blurId = useSvgId('blur')

  return (
    <svg viewBox="0 0 130 320" aria-hidden="true">
      <defs>
        <radialGradient id={glowId} cx=".55" cy=".5" r=".7">
          <stop offset="0" stopColor="#FFD2A8" />
          <stop offset=".35" stopColor="#F07A52" />
          <stop offset=".75" stopColor="#EA5B2F" />
          <stop offset="1" stopColor="#C94A1F" />
        </radialGradient>
        <pattern id={meshId} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 0H10M0 0V10" stroke="#9E3517" strokeWidth="1.6" opacity=".55" />
        </pattern>
        <filter id={blurId} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      {/* heat spilling toward the meat */}
      <ellipse cx="118" cy="160" rx="34" ry="120" fill="#FFD2A8" opacity=".45" filter={`url(#${blurId})`} />
      <rect className={styles.dark} x="10" y="8" width="100" height="292" rx="16" />
      {PANELS_Y.map((y) => (
        <g key={y}>
          <rect className={styles.panel} x="24" y={y} width="72" height="80" rx="8" fill={`url(#${glowId})`} />
          <rect x="24" y={y} width="72" height="80" rx="8" fill={`url(#${meshId})`} />
        </g>
      ))}
      <rect className={styles.dark} x="16" y="300" width="88" height="10" rx="5" />
      <circle cx="30" cy="16" r="3.5" fill="#F07A52" />
      <circle cx="44" cy="16" r="3.5" fill="#FBE3D3" opacity=".6" />
      <g>
        {WAVES.map((d) => (
          <path key={d} className={styles.wave} d={d} />
        ))}
      </g>
    </svg>
  )
}
