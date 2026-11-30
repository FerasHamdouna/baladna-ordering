'use client'

import { FindTableInput } from '@baladna/shared'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { api, ApiRequestError } from '@/lib/api'
import { tableSession } from './order.storage'
import { canScanInPage, QrScanner } from './QrScanner'
import s from './order.module.css'

const noop = () => () => {}

/**
 * «بالمطعم» without a scanned table: scan the table's QR code right here (where the browser can),
 * or type the table number and the short code printed under its QR. Either way the cart and
 * everything typed on the checkout page stay put.
 */
export function TablePicker({ invalid }: { invalid: boolean }) {
  const scannable = useSyncExternalStore(noop, canScanInPage, () => false)
  const [scanning, setScanning] = useState(false)
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const found = useCallback((t: { token: string; number?: number }) => {
    setScanning(false)
    tableSession.set(t.token, t.number)
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = FindTableInput.safeParse({ number: number.trim(), code })
    if (!parsed.success) return setErr(parsed.error.issues[0]?.message ?? 'اكتب رقم الطاولة والكود')
    setErr('')
    setBusy(true)
    try {
      const t = await api.findTable({ number: parsed.data.number, code: parsed.data.code })
      tableSession.set(t.token, t.number)
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : 'ما زبط، جرّب كمان مرة')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={s.alert} role="group" aria-label="طاولتك" data-invalid={invalid ? '' : undefined} tabIndex={-1}>
      <div className="grid w-full min-w-0 gap-3">
        <p>🪑 قلّنا على أي طاولة قاعد، وبنجيبلك الطلب عليها.</p>

        {scannable && (
          <button
            type="button"
            onClick={() => setScanning(true)}
            className="min-h-12 rounded-xl bg-orange px-4 font-extrabold text-white active:scale-[.98]"
          >
            📷 صوّر الـ QR اللي على الطاولة
          </button>
        )}

        <form onSubmit={submit} className="grid gap-2" noValidate>
          <span className="text-sm font-bold text-brown">
            {scannable ? 'أو اكتب' : 'اكتب'} رقم الطاولة والكود المكتوب تحت الـ QR:
          </span>
          <div className="grid grid-cols-[1fr_1.3fr_auto] gap-2">
            <div className={s.field}>
              <input
                inputMode="numeric"
                aria-label="رقم الطاولة"
                placeholder="الطاولة"
                value={number}
                onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 3))}
              />
            </div>
            <div className={s.field}>
              <input
                dir="ltr"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-label="كود الطاولة"
                placeholder="الكود"
                className="tracking-[0.25em] uppercase"
                value={code}
                onChange={(e) => setCode(e.target.value.slice(0, 8))}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[50px] rounded-[14px] bg-brown px-4 font-extrabold text-white disabled:opacity-60"
            >
              {busy ? '…' : 'تأكيد'}
            </button>
          </div>
          {(err || invalid) && (
            <span className="text-sm font-extrabold text-orange-600">{err || 'اختار طاولتك قبل ما تكمّل.'}</span>
          )}
        </form>

        <p className="text-[13px] font-semibold text-muted">
          أو صوّر الكود بكاميرا جوالك العادية: بترجع لهون وطلبك محفوظ. أو اختار «استلام» أو «طلب مسبق».
        </p>
      </div>
      {scanning && <QrScanner onFound={found} onClose={() => setScanning(false)} />}
    </div>
  )
}
