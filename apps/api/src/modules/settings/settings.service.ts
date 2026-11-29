import { PaymentAccount, PaymentSettings } from '@baladna/shared'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { findSetting, upsertSetting } from './settings.repository'

/**
 * Keys in the `settings` table (value is JSONB):
 * - `payment_methods`: PaymentAccount[] (the restaurant's wallets, shown to the customer)
 * - `payment_timeout_minutes`: number (default 20)
 * - `opening_hours`: { open: "HH:MM", close: "HH:MM" } in Asia/Gaza time; `close` may be past
 *   midnight (e.g. open 11:00, close 01:00). Absent = pickup times are not restricted.
 */
export const SETTING_KEYS = {
  paymentMethods: 'payment_methods',
  paymentTimeoutMinutes: 'payment_timeout_minutes',
  openingHours: 'opening_hours',
  payLaterEnabled: 'pay_later_enabled',
} as const

/** Dine-in "pay after eating" (default on; the cashier turns it off when busy). */
export async function getPayLaterEnabled(db: Db): Promise<boolean> {
  const v = await findSetting(db, SETTING_KEYS.payLaterEnabled)
  return typeof v === 'boolean' ? v : true
}

export async function setPayLaterEnabled(db: Db, enabled: boolean): Promise<boolean> {
  await upsertSetting(db, SETTING_KEYS.payLaterEnabled, enabled)
  return enabled
}

export const DEFAULT_PAYMENT_TIMEOUT_MINUTES = 20

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const OpeningHours = z.object({ open: HHMM, close: HHMM })
export type OpeningHours = z.infer<typeof OpeningHours>

export async function getPaymentTimeoutMinutes(db: Db): Promise<number> {
  const parsed = z
    .number()
    .int()
    .min(1)
    .max(240)
    .safeParse(await findSetting(db, SETTING_KEYS.paymentTimeoutMinutes))
  return parsed.success ? parsed.data : DEFAULT_PAYMENT_TIMEOUT_MINUTES
}

export async function getPaymentSettings(db: Db): Promise<PaymentSettings> {
  const raw = await findSetting(db, SETTING_KEYS.paymentMethods)
  const methods = z.array(PaymentAccount).safeParse(raw)
  return PaymentSettings.parse({
    methods: methods.success ? methods.data : [],
    paymentTimeoutMinutes: await getPaymentTimeoutMinutes(db),
    payLaterEnabled: await getPayLaterEnabled(db),
  })
}

export async function getOpeningHours(db: Db): Promise<OpeningHours | null> {
  const parsed = OpeningHours.safeParse(await findSetting(db, SETTING_KEYS.openingHours))
  return parsed.success ? parsed.data : null
}
