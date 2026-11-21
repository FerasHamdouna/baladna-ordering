import styles from './hero.module.css'

type Props = { front: string[]; back: string[] }

/** Two crossing marquee tapes moving in opposite directions. Decorative only. */
export function Tapes({ front, back }: Props) {
  return (
    <div className={styles.tapes} aria-hidden="true">
      <Tape className={styles.tapeFront} items={front} />
      <Tape className={styles.tapeBack} items={back} />
    </div>
  )
}

function Tape({ className, items }: { className: string; items: string[] }) {
  // Repeated 4× so the -50% → 0 loop stays seamless on wide screens.
  const loop = Array.from({ length: 4 }, () => items).flat()
  return (
    <div className={`${styles.tape} ${className}`}>
      <div className={styles.track}>
        {loop.map((text, i) => (
          <span key={i} className={styles.item}>
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
