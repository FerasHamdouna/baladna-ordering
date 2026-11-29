'use client'

import { useCallback, useEffect, useRef } from 'react'

/**
 * Soft two-note chime (WebAudio, no audio file to download). Browsers only allow sound after a
 * user gesture, so the context is created on the first tap or key press.
 */
export function useChime(enabled: boolean) {
  const ctx = useRef<AudioContext | null>(null)

  useEffect(() => {
    const unlock = () => {
      if (ctx.current) return
      try {
        const AC =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (AC) ctx.current = new AC()
      } catch {
        // no audio on this device
      }
    }
    document.addEventListener('pointerdown', unlock)
    document.addEventListener('keydown', unlock)
    return () => {
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('keydown', unlock)
    }
  }, [])

  useEffect(
    () => () => {
      void ctx.current?.close().catch(() => {})
      ctx.current = null
    },
    [],
  )

  return useCallback(
    (force = false) => {
      const a = ctx.current
      if ((!enabled && !force) || !a) return
      try {
        if (a.state === 'suspended') void a.resume()
        const t = a.currentTime
        for (const [f, d] of [
          [587, 0],
          [784, 0.18],
        ] as const) {
          const o = a.createOscillator()
          const g = a.createGain()
          o.type = 'sine'
          o.frequency.value = f
          g.gain.setValueAtTime(0, t + d)
          g.gain.linearRampToValueAtTime(0.1, t + d + 0.04)
          g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.7)
          o.connect(g).connect(a.destination)
          o.start(t + d)
          o.stop(t + d + 0.75)
        }
      } catch {
        // ignore
      }
    },
    [enabled],
  )
}
