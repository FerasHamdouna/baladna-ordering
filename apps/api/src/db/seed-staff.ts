/**
 * Seeds three DEV-ONLY staff accounts (npm run db:seed:staff -w @baladna/api; also run by db:seed):
 *
 *   كاشير (تجريبي)  cashier  PIN 1111
 *   مطبخ (تجريبي)   kitchen  PIN 2222
 *   مدير (تجريبي)   admin    PIN 9999
 *
 * These PINs are public (they are in the README). The script refuses to run with
 * NODE_ENV=production; real staff need their own unique PINs before launch.
 * Re-running resets these three accounts to the PINs above and re-activates them.
 */
import type { StaffRole } from '@baladna/shared'
import { config } from '../config'
import { hashPin } from '../modules/staff/pin'
import { db, sql } from './client'
import { staff } from './schema'

export const DEV_STAFF: { name: string; role: StaffRole; pin: string }[] = [
  { name: 'كاشير (تجريبي)', role: 'cashier', pin: '1111' },
  { name: 'مطبخ (تجريبي)', role: 'kitchen', pin: '2222' },
  { name: 'مدير (تجريبي)', role: 'admin', pin: '9999' },
]

if (config.NODE_ENV === 'production') {
  console.error('seed-staff: refusing to create dev staff with public PINs in production.')
  await sql.end()
  process.exit(1)
}

try {
  for (const s of DEV_STAFF) {
    const pinHash = await hashPin(s.pin)
    await db
      .insert(staff)
      .values({ name: s.name, role: s.role, pinHash })
      .onConflictDoUpdate({ target: staff.name, set: { role: s.role, pinHash, isActive: true } })
  }
  console.log('\nDev staff (DEV ONLY, never use these PINs in production):')
  for (const s of DEV_STAFF) console.log(`  ${s.role.padEnd(8)} PIN ${s.pin}  ${s.name}`)
} finally {
  await sql.end()
}
