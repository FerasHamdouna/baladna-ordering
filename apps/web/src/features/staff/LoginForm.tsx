'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ApiRequestError } from '@/lib/api'
import s from './cashier/cashier.module.css'
import l from './login.module.css'
import { homeFor, loginWithPin, mockSession, saveSession } from './session'

/** Only same-site staff paths (optionally with a tab anchor, e.g. `/staff/admin#ratings`) are allowed after login. */
const safeNext = (n: string | undefined) =>
  n && /^\/staff\/[a-z-/]*(#[a-z]+)?$/.test(n) && !n.startsWith('/staff/login') ? n : undefined

export function LoginForm({ demo, next }: { demo: boolean; next?: string }) {
  const router = useRouter()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<{ msg: string; offline: boolean } | null>(null)
  const dest = safeNext(next)
  const valid = /^\d{4,6}$/.test(pin)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setErr(null)
    try {
      const session = demo ? mockSession() : await loginWithPin(pin)
      saveSession(session)
      // Kitchen PINs go to the kitchen screen, cashier PINs to the cashier board.
      router.replace(homeFor(session.staff.role, dest))
    } catch (e2) {
      const offline = e2 instanceof ApiRequestError && (e2.status === 0 || e2.status >= 500)
      setErr({ msg: e2 instanceof Error && e2.message ? e2.message : 'ما زبط الدخول', offline })
      setPin('')
      setBusy(false)
    }
  }

  return (
    <div className={`${s.root} ${l.page}`}>
      <form className={l.card} onSubmit={submit}>
        <div className={s.brand}>
          <span className={s.mk} aria-hidden="true">
            ب
          </span>
          <span>
            بلدنا<small>دخول الموظفين</small>
          </span>
          <Link className={l.back} href="/" aria-label="رجوع للموقع">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
            رجوع
          </Link>
        </div>
        <label className={l.label} htmlFor="pin">
          رمز الموظف
        </label>
        <input
          id="pin"
          className={l.pin}
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          maxLength={6}
          placeholder="••••"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-invalid={!!err}
          aria-describedby={err ? 'pin-err' : undefined}
        />
        {err && (
          <p id="pin-err" className={l.err} role="alert">
            {err.msg}
          </p>
        )}
        <button className={`${s.btn} ${s.ok} ${s.big}`} disabled={!valid || busy}>
          {busy ? 'لحظة…' : 'ادخل'}
        </button>
        {demo ? (
          <p className={l.hint}>وضع تجريبي: أي رمز من 4 لـ 6 أرقام بيدخلك على طلبات وهمية.</p>
        ) : (
          err?.offline && (
            <Link className={l.demo} href={`/staff/login?demo=1&next=${encodeURIComponent(dest ?? '/staff/cashier')}`}>
              السيرفر مش جاهز؟ جرّب بالبيانات التجريبية
            </Link>
          )
        )}
      </form>
    </div>
  )
}
