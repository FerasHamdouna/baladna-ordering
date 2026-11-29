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

/**
 * The restaurant's day starts at 05:00 Gaza time, not at midnight: it is open past midnight, and
 * an order at 00:30 belongs to the evening before (same order-code sequence, same boards).
 */
export const BUSINESS_DAY_START_HOUR = 5

/** `YYYY-MM-DD` of the restaurant's business day (Gaza) the given instant falls in. */
export function businessDate(at: Date): string {
  // Gaza's offset never changes at 05:00, so shifting the instant by 5 h is exact enough.
  return dateFmt.format(new Date(at.getTime() - BUSINESS_DAY_START_HOUR * 3600_000))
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
