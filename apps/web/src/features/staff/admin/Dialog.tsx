'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Icon } from '../cashier/Icon'
import s from './admin.module.css'

/**
 * In-app popups for the settings screen, instead of the browser's alert/confirm boxes (which show
 * the site's IP as their title). `askConfirm` / `showNotice` can be awaited from any tab;
 * `<DialogHost />` (once, in AdminScreen) draws the open one.
 */
type Request = {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string | null
  danger: boolean
  resolve: (ok: boolean) => void
}

let current: Request | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function open(r: Omit<Request, 'resolve'>): Promise<boolean> {
  current?.resolve(false)
  return new Promise((resolve) => {
    current = { ...r, resolve }
    emit()
  })
}

function close(ok: boolean) {
  const r = current
  current = null
  emit()
  r?.resolve(ok)
}

export function askConfirm(opts: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) {
  return open({
    title: opts.title,
    message: opts.message,
    confirmLabel: opts.confirmLabel ?? 'أكيد',
    cancelLabel: 'إلغاء',
    danger: opts.danger ?? false,
  })
}

export function showNotice(opts: { title: string; message?: string; confirmLabel?: string }) {
  return open({
    title: opts.title,
    message: opts.message,
    confirmLabel: opts.confirmLabel ?? 'تمام',
    cancelLabel: null,
    danger: false,
  }).then(() => undefined)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function DialogHost() {
  const r = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )
  const okRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!r) return
    okRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [r])

  if (!r) return null
  return (
    <div
      className={s.overlay}
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && r.cancelLabel && close(false)}
    >
      <div
        className={s.cropBox}
        role={r.cancelLabel ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="dlg-title"
      >
        <div className={s.cardHead}>
          <span className={r.danger ? s.dlgIconBad : s.dlgIcon}>
            <Icon name={r.danger ? 'alert' : 'check'} />
          </span>
          <h2 id="dlg-title" className="text-lg font-extrabold">
            {r.title}
          </h2>
        </div>
        {r.message && <p className={s.muted}>{r.message}</p>}
        <div className={s.actions}>
          <button
            ref={okRef}
            type="button"
            className={`${s.btn} ${r.danger ? s.dangerBtn : s.ok}`}
            onClick={() => close(true)}
          >
            {r.confirmLabel}
          </button>
          {r.cancelLabel && (
            <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => close(false)}>
              {r.cancelLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
