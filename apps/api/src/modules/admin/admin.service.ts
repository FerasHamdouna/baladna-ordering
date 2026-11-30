import {
  type AdminSettings,
  type AdminSettingsInput,
  type AdminStaff,
  type CreateStaffInput,
  FAKE_ACCOUNT_MARK,
  PAYMENT_TIMEOUT_MAX,
  PAYMENT_TIMEOUT_MIN,
  type UpdateStaffInput,
} from '@baladna/shared'
import { and, asc, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { settings, staff } from '../../db/schema'
import { HttpError } from '../../errors'
import { upsertSetting } from '../settings/settings.repository'
import { getOpeningHours, getPayLaterEnabled, getPaymentSettings, SETTING_KEYS } from '../settings/settings.service'
import { PUBLIC_DEV_PINS } from '../staff/owner'
import { hashPin, verifyPin } from '../staff/pin'

export interface AdminDeps {
  db: Db
  now: () => Date
  /** Close a staff member's live sockets (their sessions were just ended). */
  disconnectStaff: (staffId: string) => void
}

// ── Settings ────────────────────────────────────────────────────────────────

export async function getAdminSettings(db: Db): Promise<AdminSettings> {
  const pay = await getPaymentSettings(db)
  const warnings: string[] = []
  if (pay.methods.length === 0) warnings.push('ما في ولا حساب دفع، الزبون مش رح يقدر يدفع')
  for (const m of pay.methods) {
    if (FAKE_ACCOUNT_MARK.test(m.accountNumber.trim()) || FAKE_ACCOUNT_MARK.test(m.accountHolder)) {
      warnings.push(`حساب «${m.label}» لسا وهمي، حط الرقم الحقيقي قبل الإطلاق`)
    }
  }
  return {
    paymentMethods: pay.methods,
    paymentTimeoutMinutes: Math.min(PAYMENT_TIMEOUT_MAX, Math.max(PAYMENT_TIMEOUT_MIN, pay.paymentTimeoutMinutes)),
    openingHours: await getOpeningHours(db),
    payLaterEnabled: await getPayLaterEnabled(db),
    warnings,
  }
}

export async function updateAdminSettings(db: Db, input: AdminSettingsInput): Promise<AdminSettings> {
  if (input.paymentMethods) await upsertSetting(db, SETTING_KEYS.paymentMethods, input.paymentMethods)
  if (input.paymentTimeoutMinutes !== undefined) {
    await upsertSetting(db, SETTING_KEYS.paymentTimeoutMinutes, input.paymentTimeoutMinutes)
  }
  if (input.openingHours) await upsertSetting(db, SETTING_KEYS.openingHours, input.openingHours)
  // `value` is NOT NULL: no row means "not restricted".
  if (input.openingHours === null) await db.delete(settings).where(eq(settings.key, SETTING_KEYS.openingHours))
  if (input.payLaterEnabled !== undefined) await upsertSetting(db, SETTING_KEYS.payLaterEnabled, input.payLaterEnabled)
  return getAdminSettings(db)
}

// ── Staff ───────────────────────────────────────────────────────────────────

type StaffRow = typeof staff.$inferSelect

async function usesPublicPin(row: StaffRow) {
  for (const pin of PUBLIC_DEV_PINS) if (await verifyPin(pin, row.pinHash)) return true
  return false
}

async function toAdminStaff(row: StaffRow): Promise<AdminStaff> {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    publicPin: await usesPublicPin(row),
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listStaff(db: Db): Promise<AdminStaff[]> {
  const rows = await db.select().from(staff).orderBy(asc(staff.name))
  rows.sort((a, b) => Number(b.isActive) - Number(a.isActive))
  return Promise.all(rows.map(toAdminStaff))
}

/** PINs identify the person at login, so two active staff may never share one. */
async function assertPinFree(db: Db, pin: string, exceptId?: string) {
  const rows = await db
    .select()
    .from(staff)
    .where(exceptId ? and(eq(staff.isActive, true), ne(staff.id, exceptId)) : eq(staff.isActive, true))
  for (const r of rows) {
    if (await verifyPin(pin, r.pinHash)) {
      throw new HttpError(409, 'pin_taken', 'هالرمز مستخدم لموظف ثاني، اختار رمز غيره')
    }
  }
}

async function assertNameFree(db: Db, name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: staff.id })
    .from(staff)
    .where(exceptId ? and(eq(staff.name, name), ne(staff.id, exceptId)) : eq(staff.name, name))
    .limit(1)
  if (row) throw new HttpError(409, 'name_taken', 'في موظف بنفس الاسم')
}

export async function createStaff(db: Db, input: CreateStaffInput): Promise<AdminStaff> {
  if (PUBLIC_DEV_PINS.includes(input.pin)) {
    throw new HttpError(422, 'pin_public', 'هالرمز معروف للكل (تجريبي)، اختار رمز غيره')
  }
  await assertNameFree(db, input.name)
  await assertPinFree(db, input.pin)
  const [row] = await db
    .insert(staff)
    .values({ name: input.name, role: input.role, pinHash: await hashPin(input.pin) })
    .returning()
  return toAdminStaff(row!)
}

export async function updateStaff(
  deps: AdminDeps,
  actorId: string,
  id: string,
  input: UpdateStaffInput,
): Promise<AdminStaff> {
  const { db } = deps
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'staff_not_found', 'ما لقينا هالموظف')
  const [row] = await db.select().from(staff).where(eq(staff.id, id)).limit(1)
  if (!row) throw new HttpError(404, 'staff_not_found', 'ما لقينا هالموظف')

  const self = row.id === actorId
  if (self && input.isActive === false) throw new HttpError(422, 'self_deactivate', 'ما بتقدر توقف حسابك انت')
  if (self && input.role && input.role !== 'admin') {
    throw new HttpError(422, 'self_demote', 'ما بتقدر تشيل صلاحية المدير عن حسابك')
  }
  if (input.pin && PUBLIC_DEV_PINS.includes(input.pin)) {
    throw new HttpError(422, 'pin_public', 'هالرمز معروف للكل (تجريبي)، اختار رمز غيره')
  }
  if (input.name && input.name !== row.name) await assertNameFree(db, input.name, id)

  const willBeActive = input.isActive ?? row.isActive
  // Reactivating or changing the PIN must not collide with another active member's PIN.
  if (willBeActive && input.pin) await assertPinFree(db, input.pin, id)
  // PINs are only stored hashed, so a reactivated member could collide with someone who took
  // their old PIN meanwhile: reactivating always comes with a fresh PIN.
  if (willBeActive && !row.isActive && !input.pin) {
    throw new HttpError(422, 'pin_required', 'اعطيه رمز جديد وانت بترجّع حسابه')
  }

  const losesAdmin = row.role === 'admin' && row.isActive && (!willBeActive || (input.role && input.role !== 'admin'))
  if (losesAdmin) {
    const admins = await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.role, 'admin'), eq(staff.isActive, true), ne(staff.id, id)))
    if (admins.length === 0) throw new HttpError(422, 'last_admin', 'لازم يضل مدير واحد على الأقل')
  }

  const endSessions = Boolean(input.pin) || input.isActive === false || (input.role && input.role !== row.role)
  const [updated] = await db
    .update(staff)
    .set({
      ...(input.name ? { name: input.name } : {}),
      ...(input.role ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.pin ? { pinHash: await hashPin(input.pin) } : {}),
      ...(endSessions ? { sessionsValidAfter: deps.now() } : {}),
    })
    .where(eq(staff.id, id))
    .returning()
  if (endSessions) deps.disconnectStaff(id)
  return toAdminStaff(updated!)
}
