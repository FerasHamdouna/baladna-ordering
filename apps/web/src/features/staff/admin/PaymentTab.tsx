'use client'

import { type AdminSettings, FAKE_ACCOUNT_MARK, PaymentAccountInput, type PaymentMethod } from '@baladna/shared'
import { useEffect, useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import s from './admin.module.css'

const METHODS: { method: PaymentMethod; name: string; hint: string; numberLabel: string }[] = [
  { method: 'bop', name: 'بنك فلسطين', hint: 'تحويل بنكي', numberLabel: 'رقم الحساب' },
  { method: 'palpay', name: 'PalPay', hint: 'محفظة', numberLabel: 'رقم المحفظة' },
]

type Row = { enabled: boolean; label: string; accountNumber: string; accountHolder: string }
type Form = Record<PaymentMethod, Row>

function toForm(settings: AdminSettings): Form {
  const form = {} as Form
  for (const m of METHODS) {
    const found = settings.paymentMethods.find((p) => p.method === m.method)
    form[m.method] = found
      ? { enabled: true, label: found.label, accountNumber: found.accountNumber, accountHolder: found.accountHolder }
      : { enabled: false, label: m.name, accountNumber: '', accountHolder: '' }
  }
  return form
}

export function PaymentTab({ api, notify, fail }: TabProps) {
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.settings().then((st) => {
      setSettings(st)
      setForm(toForm(st))
    }, fail)
  }, [api, fail])

  if (!form || !settings) return <p className={s.loading}>عم نحمّل…</p>

  const set = (m: PaymentMethod, patch: Partial<Row>) => setForm({ ...form, [m]: { ...form[m], ...patch } })

  const save = async () => {
    const errs: Record<string, string> = {}
    const methods = []
    for (const m of METHODS) {
      const r = form[m.method]
      if (!r.enabled) continue
      const parsed = PaymentAccountInput.safeParse({ method: m.method, ...r })
      if (!parsed.success) {
        for (const i of parsed.error.issues) errs[`${m.method}.${String(i.path[0])}`] ??= i.message
        continue
      }
      if (FAKE_ACCOUNT_MARK.test(parsed.data.accountNumber) || FAKE_ACCOUNT_MARK.test(parsed.data.accountHolder)) {
        errs[`${m.method}.accountNumber`] = 'هاد رقم وهمي، اكتب الرقم الحقيقي'
        continue
      }
      methods.push(parsed.data)
    }
    if (Object.keys(errs).length === 0 && methods.length === 0) errs._ = 'فعّل طريقة دفع وحدة على الأقل'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    setBusy(true)
    try {
      const st = await api.saveSettings({ paymentMethods: methods })
      setSettings(st)
      setForm(toForm(st))
      notify('انحفظت الحسابات. الزبون بشوفها هلأ بصفحة الدفع')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>حسابات الدفع</h1>
        <p>هاي الأرقام اللي بيحوّل عليها الزبون. راجعها منيح، أي غلط يعني فلوس بتروح لحساب ثاني.</p>
      </header>

      {settings.warnings.map((w) => (
        <div key={w} className={s.banner} role="alert">
          <Icon name="alert" />
          <span>{w}</span>
        </div>
      ))}

      <div className={s.cards}>
        {METHODS.map((m) => {
          const r = form[m.method]
          const err = (k: string) => errors[`${m.method}.${k}`]
          return (
            <div key={m.method} className={`${s.card} ${r.enabled ? '' : s.cardOff}`}>
              <div className={s.cardHead}>
                <span className={`${s.pm} ${s[m.method]}`}>{m.name}</span>
                <small>{m.hint}</small>
                <span className={s.sp} />
                <Switch
                  on={r.enabled}
                  label={r.enabled ? 'مفعّل' : 'مش مفعّل'}
                  onChange={(enabled) => set(m.method, { enabled })}
                />
              </div>
              {r.enabled && (
                <div className={s.fields}>
                  <Field label="الاسم اللي بيشوفه الزبون" error={err('label')}>
                    <input value={r.label} maxLength={60} onChange={(e) => set(m.method, { label: e.target.value })} />
                  </Field>
                  <Field label={m.numberLabel} error={err('accountNumber')}>
                    <input
                      dir="ltr"
                      inputMode={m.method === 'palpay' ? 'tel' : 'text'}
                      autoComplete="off"
                      value={r.accountNumber}
                      maxLength={40}
                      onChange={(e) => set(m.method, { accountNumber: e.target.value })}
                    />
                  </Field>
                  <Field label="اسم صاحب الحساب" error={err('accountHolder')}>
                    <input
                      value={r.accountHolder}
                      maxLength={80}
                      onChange={(e) => set(m.method, { accountHolder: e.target.value })}
                    />
                  </Field>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {errors._ && <p className={s.err}>{errors._}</p>}
      <div className={s.actions}>
        <button className={`${s.btn} ${s.ok} ${s.big}`} disabled={busy} onClick={save}>
          {busy ? 'عم نحفظ…' : 'حفظ الحسابات'}
        </button>
      </div>
    </section>
  )
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className={`${s.field} ${error ? s.fieldBad : ''}`}>
      <span className={s.flabel}>{label}</span>
      {children}
      {error ? <span className={s.ferr}>{error}</span> : hint ? <span className={s.fhint}>{hint}</span> : null}
    </label>
  )
}

export function Switch({
  on,
  label,
  onChange,
  disabled,
}: {
  on: boolean
  label: string
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={s.switch}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className={s.knob} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
