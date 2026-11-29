import { StaffName, StaffPin, type StaffRole } from '@baladna/shared'
import { and, eq, inArray, ne } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { staff } from '../../db/schema'
import { hashPin, verifyPin } from './pin'

/** The dev seed's accounts (seed-staff.ts). Their PINs are public, so they never stay active at launch. */
export const DEV_STAFF: { name: string; role: StaffRole; pin: string }[] = [
  { name: 'كاشير (تجريبي)', role: 'cashier', pin: '1111' },
  { name: 'مطبخ (تجريبي)', role: 'kitchen', pin: '2222' },
  { name: 'مدير (تجريبي)', role: 'admin', pin: '9999' },
]
export const PUBLIC_DEV_PINS = DEV_STAFF.map((s) => s.pin)

export class OwnerSetupError extends Error {}

/**
 * Launch step: creates (or resets) the owner's admin account with a private PIN, then turns off
 * every account that still uses a public dev PIN and ends their sessions. Used by
 * `npm run staff:create-admin` locally and on the server.
 */
export async function setUpOwner(db: Db, input: { name: string; pin: string }, now = new Date()) {
  const name = StaffName.safeParse(input.name)
  if (!name.success) throw new OwnerSetupError(name.error.issues[0]!.message)
  const pin = StaffPin.safeParse(input.pin)
  if (!pin.success) throw new OwnerSetupError(pin.error.issues[0]!.message)
  if (PUBLIC_DEV_PINS.includes(pin.data)) throw new OwnerSetupError('هالرمز معروف للكل (تجريبي)، اختار رمز غيره')

  const [existing] = await db.select().from(staff).where(eq(staff.name, name.data)).limit(1)
  const others = await db
    .select()
    .from(staff)
    .where(existing ? and(eq(staff.isActive, true), ne(staff.id, existing.id)) : eq(staff.isActive, true))
  for (const o of others) {
    if (await verifyPin(pin.data, o.pinHash)) {
      throw new OwnerSetupError(`هالرمز مستخدم لـ «${o.name}»، اختار رمز غيره`)
    }
  }

  const pinHash = await hashPin(pin.data)
  const [owner] = existing
    ? await db
        .update(staff)
        .set({ role: 'admin', pinHash, isActive: true, sessionsValidAfter: now })
        .where(eq(staff.id, existing.id))
        .returning()
    : await db.insert(staff).values({ name: name.data, role: 'admin', pinHash }).returning()

  // Every other active account still on a public PIN (the dev seed's, or anyone given one) goes off.
  const active = await db
    .select()
    .from(staff)
    .where(and(eq(staff.isActive, true), ne(staff.id, owner!.id)))
  const publicOnes: string[] = []
  for (const s of active) {
    for (const p of PUBLIC_DEV_PINS) {
      if (await verifyPin(p, s.pinHash)) {
        publicOnes.push(s.id)
        break
      }
    }
  }
  const off = publicOnes.length
    ? await db
        .update(staff)
        .set({ isActive: false, sessionsValidAfter: now })
        .where(inArray(staff.id, publicOnes))
        .returning({ name: staff.name })
    : []

  return { owner: owner!, created: !existing, deactivated: off.map((o) => o.name) }
}
