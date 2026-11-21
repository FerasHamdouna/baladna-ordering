import type { CSSProperties, ReactNode } from 'react'
import styles from './Sticker.module.css'

type Tone = 'peach' | 'white' | 'brown'

type Props = {
  children: ReactNode
  tone?: Tone
  /** Tilt in degrees. */
  rotate?: number
  /** Entrance delay in seconds. */
  delay?: number
  /** Absolute position inside the nearest positioned parent, e.g. { top: '-4%', right: '6%' }. */
  position: Pick<CSSProperties, 'top' | 'right' | 'bottom' | 'left'>
}

/** Tilted, bordered pill that pops in and sways. Decorative. */
export function Sticker({ children, tone = 'peach', rotate = -6, delay = 0, position }: Props) {
  const style = { ...position, '--r': `${rotate}deg`, '--delay': `${delay}s` } as CSSProperties
  return (
    <span className={`${styles.sticker} ${styles[tone]}`} style={style} aria-hidden="true">
      {children}
    </span>
  )
}
