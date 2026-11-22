/**
 * Seeds what ordering needs (npm run db:seed:ordering -w @baladna/api; also run by db:seed):
 * - tables 1–12 with random QR tokens. Existing tables keep their token (printed QR codes stay valid).
 * - settings: payment_methods (FAKE placeholders) and payment_timeout_minutes (20).
 *   Existing settings are never overwritten, so real numbers entered later survive a re-seed.
 *
 * Prints every table's token and the URL to encode in its QR code.
 */
import { randomBytes } from 'node:crypto'
import type { PaymentAccount } from '@baladna/shared'
import { asc } from 'drizzle-orm'
import { SETTING_KEYS } from '../modules/settings/settings.service'
import { db, sql } from './client'
import { settings, tables } from './schema'

const TABLE_COUNT = 12
/** Where the web app's table entry point will live; QR codes encode `${WEB_URL}/t/<token>`. */
const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000'

// TODO(restaurant): replace with the real account/wallet numbers. These are FAKE placeholders.
const PLACEHOLDER_PAYMENT_METHODS: PaymentAccount[] = [
  {
    method: 'bop',
    label: 'بنك فلسطين',
    accountNumber: '0000000-TODO-FAKE',
    accountHolder: 'TODO: اسم صاحب الحساب',
  },
  {
    method: 'palpay',
    label: 'PalPay',
    accountNumber: '0590000000-TODO-FAKE',
    accountHolder: 'TODO: اسم صاحب المحفظة',
  },
]

try {
  await db
    .insert(tables)
    .values(
      Array.from({ length: TABLE_COUNT }, (_, i) => ({
        number: i + 1,
        qrToken: randomBytes(12).toString('base64url'),
      })),
    )
    .onConflictDoNothing({ target: tables.number })

  await db
    .insert(settings)
    .values([
      { key: SETTING_KEYS.paymentMethods, value: PLACEHOLDER_PAYMENT_METHODS },
      { key: SETTING_KEYS.paymentTimeoutMinutes, value: 20 },
    ])
    .onConflictDoNothing({ target: settings.key })

  const all = await db.select().from(tables).orderBy(asc(tables.number))
  console.log(`\nTables (${all.length}): number  token  QR URL`)
  for (const t of all) {
    console.log(
      `  ${String(t.number).padStart(2)}  ${t.qrToken}  ${WEB_URL}/t/${t.qrToken}${t.isActive ? '' : '  (inactive)'}`,
    )
  }
  const rows = await db.select().from(settings)
  console.log('\nSettings:')
  for (const s of rows) console.log(`  ${s.key} = ${JSON.stringify(s.value)}`)
  console.log('\n⚠  payment_methods are FAKE placeholders (TODO): set the real numbers before launch.')
} finally {
  await sql.end()
}
