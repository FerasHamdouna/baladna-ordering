import { useMemo } from 'react'
import { encodeQr, qrSvgPath } from '@/lib/qr'

/** A table URL as a crisp, printable QR code (black on white, 4-module quiet zone). */
export function QrCode({ value, className, title }: { value: string; className?: string; title?: string }) {
  const { d, size } = useMemo(() => qrSvgPath(encodeQr(value, 'Q')), [value])
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={title ?? value}
    >
      <rect width={size} height={size} style={{ fill: '#fff', stroke: 'none' }} />
      <path d={d} style={{ fill: '#000', stroke: 'none' }} />
    </svg>
  )
}

/** The URL a table's QR code opens: this site's own origin, so it follows the deployed domain. */
export const tableUrl = (origin: string, token: string) => `${origin}/t/${token}`

/** True when this origin only works on the restaurant Wi-Fi / this computer (not for printing). */
export function isLocalOrigin(origin: string): boolean {
  try {
    const h = new URL(origin).hostname
    return (
      h === 'localhost' ||
      h.endsWith('.localhost') ||
      /^127\./.test(h) ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    )
  } catch {
    return true
  }
}
