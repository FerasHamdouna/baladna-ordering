'use client'

import { useEffect, useRef, useState } from 'react'

/** Minimal typing of the Shape Detection API (Chrome on Android; not in TypeScript's DOM lib). */
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type DetectorCtor = new (opts: { formats: string[] }) => Detector

/**
 * True where an in-page QR scanner can work: a built-in QR reader (BarcodeDetector) and camera
 * access, which browsers only allow on HTTPS (or localhost). Elsewhere the customer types the
 * table code instead, or scans with the phone's own camera app.
 */
export function canScanInPage(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'BarcodeDetector' in window &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  )
}

/** A table QR code encodes `<site>/t/<token>` (optionally `?n=<number>`). */
export function parseTableQr(raw: string): { token: string; number?: number } | null {
  try {
    const url = new URL(raw)
    const m = /\/t\/([^/?#]+)/.exec(url.pathname)
    if (!m) return null
    const token = decodeURIComponent(m[1]!)
    if (token.length < 8 || token.length > 128) return null
    const n = Number(url.searchParams.get('n'))
    return { token, number: Number.isInteger(n) && n > 0 ? n : undefined }
  } catch {
    return null
  }
}

/** Full-screen camera view that closes itself once it reads a table's QR code. */
export function QrScanner({
  onFound,
  onClose,
}: {
  onFound: (table: { token: string; number?: number }) => void
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [wrong, setWrong] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let stopped = false
    const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector
    const detector = new Ctor({ formats: ['qr_code'] })

    const tick = async () => {
      if (stopped || !video.current) return
      try {
        const codes = video.current.readyState >= 2 ? await detector.detect(video.current) : []
        for (const c of codes) {
          const table = parseTableQr(c.rawValue)
          if (table) {
            stopped = true
            navigator.vibrate?.(40)
            return onFound(table)
          }
          setWrong(true)
        }
      } catch {
        // a frame that could not be read: try the next one
      }
      timer = window.setTimeout(tick, 250)
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (s) => {
        stream = s
        if (stopped || !video.current) return s.getTracks().forEach((t) => t.stop())
        video.current.srcObject = s
        await video.current.play().catch(() => {})
        void tick()
      })
      .catch(() => setError('ما قدرنا نفتح الكاميرا. اسمح للموقع يستعمل الكاميرا، أو اكتب كود الطاولة.'))

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onFound])

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="صوّر QR الطاولة"
    >
      <div className="grid w-full max-w-sm gap-3 rounded-3xl bg-cream p-4 text-center">
        <h2 className="font-display text-2xl text-brown">وجّه الكاميرا على QR الطاولة</h2>
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-black">
          <video ref={video} className="size-full object-cover" playsInline muted />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/90 shadow-[0_0_0_999px_rgb(0_0_0/0.35)]"
          />
        </div>
        {error ? (
          <p className="font-bold text-orange-600">{error}</p>
        ) : (
          <p className="text-sm font-semibold text-muted">
            {wrong ? 'هاد مش QR طاولة من بلدنا. صوّر الكود اللي على طاولتك.' : 'أول ما يبين الكود بنقرأه لحالنا.'}
          </p>
        )}
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-xl border border-line bg-white font-extrabold text-brown"
        >
          إلغاء
        </button>
      </div>
    </div>
  )
}
