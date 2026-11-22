/** The restaurant's clock. Order codes reset and opening hours are checked in this zone. */
export const BUSINESS_TZ = 'Asia/Gaza'

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** `YYYY-MM-DD` in Gaza for the given instant. */
export function businessDate(at: Date): string {
  return dateFmt.format(at)
}

/** Minutes since local (Gaza) midnight for the given instant. */
export function businessMinutes(at: Date): number {
  const [h, m] = timeFmt.format(at).split(':').map(Number)
  return h! * 60 + m!
}

/** Is `at` within [open, close)? `close <= open` means the window runs past midnight. */
export function isWithinHours(at: Date, hours: { open: string; close: string }): boolean {
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const t = businessMinutes(at)
  const open = toMin(hours.open)
  const close = toMin(hours.close)
  return close > open ? t >= open && t < close : t >= open || t < close
}
