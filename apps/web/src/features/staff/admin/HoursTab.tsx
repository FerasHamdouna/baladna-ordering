'use client'

import { type AdminSettings, OpeningHours, PAYMENT_TIMEOUT_MAX, PAYMENT_TIMEOUT_MIN } from '@baladna/shared'
import { useEffect, useState } from 'react'
import type { TabProps } from './AdminScreen'
import { Field, Switch } from './PaymentTab'
import s from './admin.module.css'

export function HoursTab({ api, notify, fail }: TabProps) {
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const [timeout, setTimeoutMin] = useState('')
  const [limited, setLimited] = useState(false)
  const [open, setOpen] = useState('11:00')
  const [close, setClose] = useState('01:00')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const apply = (st: AdminSettings) => {
    setSettings(st)
    setTimeoutMin(String(st.paymentTimeoutMinutes))
    setLimited(st.openingHours !== null)
    if (st.openingHours) {
      setOpen(st.openingHours.open)
      setClose(st.openingHours.close)
    }
  }
  useEffect(() => {
    api.settings().then(apply, fail)
  }, [api, fail])

  if (!settings) return <p className={s.loading}>عم نحمّل…</p>

  const togglePayLater = async (enabled: boolean) => {
    setSettings({ ...settings, payLaterEnabled: enabled })
    try {
      const st = await api.saveSettings({ payLaterEnabled: enabled })
      setSettings((prev) => (prev ? { ...prev, payLaterEnabled: st.payLaterEnabled } : st))
      notify(enabled ? 'الدفع بعد الأكل صار مفتوح للطاولات' : 'سكّرنا الدفع بعد الأكل')
    } catch (e) {
      setSettings((prev) => (prev ? { ...prev, payLaterEnabled: !enabled } : prev))
      fail(e)
    }
  }

  const save = async () => {
    const errs: Record<string, string> = {}
    const minutes = Number(timeout)
    if (!Number.isInteger(minutes) || minutes < PAYMENT_TIMEOUT_MIN || minutes > PAYMENT_TIMEOUT_MAX) {
      errs.timeout = `من ${PAYMENT_TIMEOUT_MIN} لـ ${PAYMENT_TIMEOUT_MAX} دقيقة`
    }
    let hours: OpeningHours | null = null
    if (limited) {
      const parsed = OpeningHours.safeParse({ open, close })
      if (parsed.success) hours = parsed.data
      else errs.hours = parsed.error.issues[0]?.message ?? 'الوقت غلط'
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      apply(await api.saveSettings({ paymentTimeoutMinutes: minutes, openingHours: hours }))
      notify('انحفظ')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const overnight = limited && close < open

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>الدوام والمهلة</h1>
      </header>

      <div className={s.cards}>
        <div className={s.card}>
          <div className={s.cardHead}>
            <strong>الدفع بعد الأكل</strong>
            <span className={s.sp} />
            <Switch
              on={settings.payLaterEnabled}
              label={settings.payLaterEnabled ? 'مفتوح' : 'مسكّر'}
              onChange={togglePayLater}
            />
          </div>
          <p className={s.muted}>
            لطلبات الطاولات بس. سكّره وقت الزحمة، والكاشير كمان بيقدر يغيّره من شاشته. بينحفظ لحاله.
          </p>
        </div>

        <div className={s.card}>
          <div className={s.cardHead}>
            <strong>مهلة الدفع</strong>
          </div>
          <Field
            label="كم دقيقة معاه الزبون ليحوّل ويرفع الإشعار"
            error={errors.timeout}
            hint="بعدها الطلب بيلغى لحاله. بيأثر على الطلبات الجديدة بس."
          >
            <span className={s.withUnit}>
              <input
                dir="ltr"
                inputMode="numeric"
                maxLength={3}
                value={timeout}
                onChange={(e) => setTimeoutMin(e.target.value.replace(/\D/g, ''))}
              />
              <span>دقيقة</span>
            </span>
          </Field>
        </div>

        <div className={s.card}>
          <div className={s.cardHead}>
            <strong>ساعات الدوام</strong>
            <span className={s.sp} />
            <Switch on={limited} label={limited ? 'محددة' : 'مفتوح دايماً'} onChange={setLimited} />
          </div>
          <p className={s.muted}>
            بتحدد أوقات الاستلام اللي بيقدر يختارها الزبون للطلب المسبق (بتوقيت غزة).
          </p>
          {limited && (
            <div className={s.row2}>
              <Field label="بنفتح الساعة">
                <input type="time" dir="ltr" value={open} onChange={(e) => setOpen(e.target.value)} />
              </Field>
              <Field label="بنسكّر الساعة" hint={overnight ? 'بعد نص الليل (اليوم اللي بعده)' : undefined}>
                <input type="time" dir="ltr" value={close} onChange={(e) => setClose(e.target.value)} />
              </Field>
            </div>
          )}
          {errors.hours && <p className={s.err}>{errors.hours}</p>}
        </div>
      </div>

      <div className={s.actions}>
        <button className={`${s.btn} ${s.ok} ${s.big}`} disabled={busy} onClick={save}>
          {busy ? 'عم نحفظ…' : 'حفظ المهلة والدوام'}
        </button>
      </div>
    </section>
  )
}
