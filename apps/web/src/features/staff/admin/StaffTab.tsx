'use client'

import { type AdminStaff, StaffName, StaffPin, type StaffRole, STAFF_ROLE_LABEL_AR } from '@baladna/shared'
import { useEffect, useState } from 'react'
import { ApiRequestError } from '@/lib/api'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { Field } from './PaymentTab'
import { askConfirm, showNotice } from './Dialog'
import s from './admin.module.css'

const ROLES: StaffRole[] = ['cashier', 'kitchen', 'admin']

/** A random 6-digit PIN that is not one of the public dev PINs. */
function randomPin() {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return String(100000 + (a[0]! % 900000))
}

type Edit = { id: string; kind: 'pin' | 'reactivate' } | null

export function StaffTab({ api, me, notify, fail }: TabProps & { me: string }) {
  const [list, setList] = useState<AdminStaff[] | null>(null)
  const [edit, setEdit] = useState<Edit>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [add, setAdd] = useState({ name: '', role: 'cashier' as StaffRole, pin: '' })
  const [addErr, setAddErr] = useState<Record<string, string>>({})
  const [shownPin, setShownPin] = useState<{ name: string; pin: string } | null>(null)

  const load = () => api.staff().then((r) => setList(r.staff), fail)
  useEffect(() => {
    api.staff().then((r) => setList(r.staff), fail)
  }, [api, fail])

  if (!list) return <p className={s.loading}>عم نحمّل…</p>

  const replace = (row: AdminStaff) => setList((l) => l && l.map((x) => (x.id === row.id ? row : x)))

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const submitPin = (row: AdminStaff) =>
    run(async () => {
      const p = StaffPin.safeParse(pin)
      if (!p.success) return notify(p.error.issues[0]!.message, 'bad')
      const updated = await api.updateStaff(
        row.id,
        edit?.kind === 'reactivate' ? { pin: p.data, isActive: true } : { pin: p.data },
      )
      replace(updated)
      setEdit(null)
      setPin('')
      setShownPin({ name: row.name, pin: p.data })
      if (row.id === me) {
        // Changing your own PIN ends your own sessions too: back to the PIN screen.
        await showNotice({
          title: 'تغيّر رمزك',
          message: `رمزك الجديد ${p.data}. ادخل فيه من جديد.`,
          confirmLabel: 'ادخل',
        })
        return fail(new ApiRequestError(401, 'staff_auth_required', ''))
      }
      notify(edit?.kind === 'reactivate' ? `رجع حساب ${row.name}` : `تغيّر رمز ${row.name} وطلع من كل الأجهزة`)
    })

  const deactivate = (row: AdminStaff) =>
    run(async () => {
      const ok = await askConfirm({
        title: `توقف حساب «${row.name}»؟`,
        message: 'رح يطلع من الشاشة فوراً وما بيقدر يدخل لحد ما ترجّعه.',
        confirmLabel: 'وقّف الحساب',
        danger: true,
      })
      if (!ok) return
      replace(await api.updateStaff(row.id, { isActive: false }))
      notify(`انوقف حساب ${row.name}`)
    })

  const changeRole = (row: AdminStaff, role: StaffRole) =>
    run(async () => {
      replace(await api.updateStaff(row.id, { role }))
      notify(`${row.name} صار ${STAFF_ROLE_LABEL_AR[role]}`)
    })

  const rename = (row: AdminStaff) =>
    run(async () => {
      const raw = window.prompt('الاسم الجديد', row.name.replace(/\s*\(تجريبي\)\s*$/, ''))
      if (raw === null || raw.trim() === row.name) return
      const n = StaffName.safeParse(raw)
      if (!n.success) return notify(n.error.issues[0]!.message, 'bad')
      replace(await api.updateStaff(row.id, { name: n.data }))
      notify(`صار اسمه «${n.data}»`)
    })

  const submitAdd = () =>
    run(async () => {
      const errs: Record<string, string> = {}
      const n = StaffName.safeParse(add.name)
      const p = StaffPin.safeParse(add.pin)
      if (!n.success) errs.name = n.error.issues[0]!.message
      if (!p.success) errs.pin = p.error.issues[0]!.message
      setAddErr(errs)
      if (!n.success || !p.success) return
      const created = await api.addStaff({ name: n.data, role: add.role, pin: p.data })
      setShownPin({ name: created.name, pin: p.data })
      setAdd({ name: '', role: 'cashier', pin: '' })
      await load()
      notify(`انضاف ${created.name}`)
    })

  const publicCount = list.filter((x) => x.isActive && x.publicPin).length

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>الموظفين</h1>
        <p>كل موظف إله رمز خاص فيه. الرمز بيحدد مين هو، فما في اثنين بنفس الرمز.</p>
      </header>

      {publicCount > 0 && (
        <div className={s.banner} role="alert">
          <Icon name="alert" />
          <span>
            في {publicCount} {publicCount === 1 ? 'حساب' : 'حسابات'} لسا برموز تجريبية معروفة (1111 / 2222 / 9999). غيّر
            رموزهم أو أوقفهم قبل الإطلاق.
          </span>
        </div>
      )}

      {shownPin && (
        <div className={`${s.banner} ${s.bannerOk}`}>
          <Icon name="check" />
          <span>
            رمز {shownPin.name}: <b className={s.code}>{shownPin.pin}</b>. اعطيه إياه هلأ، ما رح نقدر نورجيك إياه مرة
            ثانية.
          </span>
          <button className={`${s.btn} ${s.ghost}`} onClick={() => setShownPin(null)}>
            تمام
          </button>
        </div>
      )}

      <ul className={s.list}>
        {list.map((row) => {
          const editing = edit?.id === row.id
          return (
            <li key={row.id} className={`${s.staffRow} ${row.isActive ? '' : s.cardOff}`}>
              <div className={s.staffMain}>
                <strong>{row.name}</strong>
                {row.id === me && <span className={`${s.flag} ${s.info}`}>انت</span>}
                {!row.isActive && <span className={s.flag}>موقوف</span>}
                {row.isActive && row.publicPin && <span className={`${s.flag} ${s.warn}`}>رمز تجريبي</span>}
                <span className={s.sp} />
                <RoleSeg
                  label={`دور ${row.name}`}
                  value={row.role}
                  disabled={busy || row.id === me || !row.isActive}
                  onChange={async (role) => {
                    const ok = await askConfirm({
                      title: `${row.name} يصير ${STAFF_ROLE_LABEL_AR[role]}؟`,
                      message: 'رح يطلع من الشاشة اللي فاتح عليها، ويدخل من جديد على شاشته الجديدة.',
                      confirmLabel: 'غيّر الدور',
                    })
                    if (ok) changeRole(row, role)
                  }}
                />
              </div>

              {editing ? (
                <div className={s.inlineForm}>
                  <input
                    className={s.pinInput}
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    placeholder="رمز جديد"
                    aria-label="الرمز الجديد"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    autoFocus
                  />
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setPin(randomPin())}>
                    عشوائي
                  </button>
                  <button className={`${s.btn} ${s.ok}`} disabled={busy} onClick={() => submitPin(row)}>
                    {edit.kind === 'reactivate' ? 'رجّع الحساب' : 'غيّر الرمز'}
                  </button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setEdit(null)}>
                    إلغاء
                  </button>
                </div>
              ) : (
                <div className={s.rowActions}>
                  {row.isActive ? (
                    <>
                      <button
                        className={s.btn}
                        disabled={busy}
                        onClick={() => {
                          setPin('')
                          setEdit({ id: row.id, kind: 'pin' })
                        }}
                      >
                        تغيير الرمز
                      </button>
                      <button className={s.btn} disabled={busy} onClick={() => rename(row)}>
                        تعديل الاسم
                      </button>
                      {row.id !== me && (
                        <button className={`${s.btn} ${s.bad}`} disabled={busy} onClick={() => deactivate(row)}>
                          إيقاف
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      className={`${s.btn} ${s.softOk}`}
                      disabled={busy}
                      onClick={() => {
                        setPin('')
                        setEdit({ id: row.id, kind: 'reactivate' })
                      }}
                    >
                      إرجاع الحساب
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className={s.card}>
        <div className={s.cardHead}>
          <strong>إضافة موظف</strong>
        </div>
        <div className={s.fields}>
          <Field label="الاسم" error={addErr.name}>
            <input value={add.name} maxLength={40} onChange={(e) => setAdd({ ...add, name: e.target.value })} />
          </Field>
          <div className={s.field}>
            <span className={s.flabel}>الدور</span>
            <RoleSeg label="الدور" value={add.role} onChange={(role) => setAdd({ ...add, role })} />
          </div>
          <Field label="الرمز (4 لـ 6 أرقام)" error={addErr.pin}>
            <span className={s.withUnit}>
              <input
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={add.pin}
                onChange={(e) => setAdd({ ...add, pin: e.target.value.replace(/\D/g, '') })}
              />
              <button
                type="button"
                className={`${s.btn} ${s.ghost}`}
                onClick={() => setAdd({ ...add, pin: randomPin() })}
              >
                عشوائي
              </button>
            </span>
          </Field>
        </div>
        <div className={s.actions}>
          <button className={`${s.btn} ${s.ok}`} disabled={busy} onClick={submitAdd}>
            <Icon name="plus" />
            إضافة
          </button>
        </div>
      </div>
    </section>
  )
}

/** The three roles as one-tap buttons (instead of a dropdown). */
function RoleSeg({
  value,
  onChange,
  label,
  disabled,
}: {
  value: StaffRole
  onChange: (role: StaffRole) => void
  label: string
  disabled?: boolean
}) {
  return (
    <div className={`${s.seg} ${s.roleSeg}`} role="group" aria-label={label}>
      {ROLES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={value === r}
          disabled={disabled}
          onClick={() => r !== value && onChange(r)}
        >
          {STAFF_ROLE_LABEL_AR[r]}
        </button>
      ))}
    </div>
  )
}
