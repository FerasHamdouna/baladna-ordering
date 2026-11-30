'use client'

import { PAID_VIA_LABEL_AR, type PaidVia, type StaffOrder, type TableCall } from '@baladna/shared'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ApiRequestError } from '@/lib/api'
import { logout, type StaffSession } from '../session'
import { createApiSource } from './apiSource'
import s from './cashier.module.css'
import { Icon } from './Icon'
import { createMockSource } from './mockSource'
import {
  LANES,
  PAY_LABEL,
  REASONS,
  TYPE_ICON,
  UNDO_MS,
  duplicateOf,
  fmtAgo,
  fmtMin,
  isLate,
  isManual,
  isResubmit,
  isWaiting,
  itemsText,
  kitchenSince,
  laneOf,
  laneSort,
  matches,
  money,
  owesPayment,
  readySince,
  seenKey,
  typeText,
  uploadedAt,
  who,
  type Lane,
} from './model'
import type { CashierAction, CashierSource } from './source'
import { SpamDialog } from './SpamDialog'
import { useChime } from './useChime'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const SESSION_KEY = 'baladna.staff.session'
const noopSubscribe = () => () => {}
/** The stored session string, or null when there is none or it has expired. */
const readRaw = () => {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as StaffSession
    return v?.token && Date.parse(v.expiresAt) > Date.now() ? raw : null
  } catch {
    return null
  }
}

type Toast = { id: number; msg: string; undo?: () => void; err?: boolean }
type Rej = { code: string; reason: string | null; msg: string }
type Filters = { pay: string; type: string; q: string }

const CALL_TEXT = { waiter: 'بدهم القرصون', bill: 'بدهم الحساب' } as const

export function CashierScreen({ demo }: { demo: boolean }) {
  const router = useRouter()
  // undefined on the server / first paint, then the stored session (or null).
  const raw = useSyncExternalStore(noopSubscribe, readRaw, () => undefined)
  const session = useMemo<StaffSession | null | undefined>(() => {
    if (raw === undefined) return undefined
    if (!raw) return null
    try {
      return JSON.parse(raw) as StaffSession
    } catch {
      return null
    }
  }, [raw])

  const loginHref = `/staff/login?next=/staff/cashier${demo ? '&demo=1' : ''}`
  useEffect(() => {
    if (session === null) router.replace(loginHref)
  }, [session, router, loginHref])

  if (!session) return <div className={s.root} aria-busy="true" />
  if (session.staff.role === 'kitchen') return <WrongRole session={session} />
  return <Board key={`${session.mode}:${session.token}`} session={session} loginHref={loginHref} />
}

function WrongRole({ session }: { session: StaffSession }) {
  const router = useRouter()
  return (
    <div className={s.root}>
      <div className={s.banner} role="alert">
        <Icon name="alert" />
        <span>هالشاشة للكاشير والمدير بس. انت داخل بحساب المطبخ.</span>
        <button
          className={s.btn}
          onClick={async () => {
            await logout(session)
            router.replace('/staff/login?next=/staff/cashier')
          }}
        >
          خروج
        </button>
      </div>
    </div>
  )
}

function Board({ session, loginHref }: { session: StaffSession; loginHref: string }) {
  const router = useRouter()
  const source = useMemo<CashierSource>(
    () => (session.mode === 'mock' ? createMockSource() : createApiSource(session.token)),
    [session.mode, session.token],
  )
  const isMock = source.kind === 'mock'

  const [orders, setOrders] = useState<Record<string, StaffOrder>>({})
  const [overlay, setOverlay] = useState<Record<string, StaffOrder>>({})
  const [calls, setCalls] = useState<TableCall[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [live, setLive] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [f, setF] = useState<Filters>({ pay: 'all', type: 'all', q: '' })
  const [lane, setLane] = useState<Lane>('verify')
  const [seen, setSeen] = useState<Record<string, true>>({})
  const [typedRef, setTypedRef] = useState<Record<string, string>>({})
  const [rejTitle, setRejTitle] = useState<Record<string, string>>({})
  const [sheet, setSheet] = useState<{ code: string | null; open: boolean }>({ code: null, open: false })
  const [rej, setRej] = useState<Rej | null>(null)
  const [lb, setLb] = useState<{ code: string; zoom: boolean } | null>(null)
  const [callsOpen, setCallsOpen] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [toastOn, setToastOn] = useState(false)
  const [sound, setSound] = useState(true)
  const [announce, setAnnounce] = useState('')
  /** Dine-in "pay after eating" switch; null until loaded. */
  const [payLaterOn, setPayLaterOn] = useState<boolean | null>(null)
  /** Pay-after-eating order whose payment the cashier is recording. */
  const [payCode, setPayCode] = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const chromeRef = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const showToastRef = useRef<((msg: string, undo?: () => void, err?: boolean) => void) | null>(null)
  const pending = useRef(
    new Map<string, { timer: ReturnType<typeof setTimeout>; run: (keepalive?: boolean) => Promise<void> }>(),
  )
  const ding = useChime(sound)

  // ---------- data ----------
  const upsert = useCallback((o: StaffOrder) => setOrders((prev) => ({ ...prev, [o.code]: o })), [])

  const onAuthError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiRequestError && e.status === 401) {
        void logout(session).finally(() => router.replace(loginHref))
        return true
      }
      return false
    },
    [session, router, loginHref],
  )

  const reload = useCallback(() => {
    Promise.all([source.loadBoard(), source.loadCalls()])
      .then(([board, c]) => {
        const next: Record<string, StaffOrder> = {}
        for (const list of Object.values(board.columns)) for (const o of list) next[o.code] = o
        setOrders(next)
        setCalls(c)
        setLoaded(true)
        setLoadError(null)
      })
      .catch((e: unknown) => {
        if (onAuthError(e)) return
        setLoadError(e instanceof Error ? e.message : 'ما قدرنا نجيب الطلبات.')
      })
  }, [source, onAuthError])

  useEffect(() => {
    source
      .getPayLater()
      .then(setPayLaterOn)
      .catch(() => {})
  }, [source])

  const togglePayLater = useCallback(() => {
    if (payLaterOn === null) return
    const next = !payLaterOn
    setPayLaterOn(next)
    source
      .setPayLater(next)
      .then((v) => {
        setPayLaterOn(v)
        showToastRef.current?.(v ? 'الدفع بعد الأكل صار متاح للطاولات' : 'سكّرنا الدفع بعد الأكل')
      })
      .catch((e: unknown) => {
        setPayLaterOn(!next)
        if (onAuthError(e)) return
        showToastRef.current?.('ما زبط تغيير الإعداد، جرّب كمان مرة', undefined, true)
      })
  }, [payLaterOn, source, onAuthError])

  useEffect(() => {
    reload()
    const unsub = source.subscribe({
      order: upsert,
      callNew: (c) => setCalls((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c])),
      callResolved: (c) => setCalls((prev) => prev.filter((x) => x.id !== c.id)),
      live: setLive,
      resync: reload,
      unauthorized: () => onAuthError(new ApiRequestError(401, 'staff_auth_required', '')),
    })
    return unsub
  }, [source, reload, upsert, onAuthError])

  // Safety net for a weak line: refetch often while the socket is down, rarely while it is up
  // (also renews the signed receipt URLs), and whenever the tablet wakes up.
  useEffect(() => {
    if (isMock) return
    const t = setInterval(reload, live ? 120_000 : 20_000)
    const onVisible = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [isMock, live, reload])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // ---------- derived ----------
  const all = useMemo(() => ({ ...orders, ...overlay }), [orders, overlay])
  const active = useMemo(() => Object.values(all).filter((o) => laneOf(o)), [all])
  const byLane = useMemo(() => {
    const r: Record<Lane, StaffOrder[]> = { verify: [], pay: [], kitchen: [], ready: [] }
    for (const o of active) if (matches(o, f)) r[laneOf(o)!].push(o)
    for (const l of LANES) r[l.s].sort(laneSort(l.s))
    return r
  }, [active, f])
  const counts = useMemo(() => {
    const c = { bop: 0, palpay: 0, dine_in: 0, pickup: 0, preorder: 0 }
    for (const o of active) {
      c[o.paymentMethod]++
      c[o.type]++
    }
    return c
  }, [active])
  const doneToday = useMemo(
    () => Object.values(all).filter((o) => ['served', 'picked_up', 'closed'].includes(o.status)).length,
    [all],
  )
  const avgConfirm = useMemo(() => {
    const d = Object.values(all)
      .filter((o) => o.timestamps.confirmedAt && o.timestamps.paymentSubmittedAt)
      .map((o) => Date.parse(o.timestamps.confirmedAt!) - Date.parse(o.timestamps.paymentSubmittedAt!))
      .filter((x) => x >= 0)
    if (!d.length) return '—'
    const sec = Math.round(d.reduce((a, b) => a + b, 0) / d.length / 1000)
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
  }, [all])
  const verifyAll = useMemo(() => active.filter((o) => o.status === 'payment_submitted'), [active])
  const unseenCount = verifyAll.filter((o) => !seen[seenKey(o)]).length
  const dupOf = useCallback((o: StaffOrder) => duplicateOf(o, typedRef[o.code], Object.values(all)), [typedRef, all])

  // ---------- chime + title ----------
  const knownUploads = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!loaded) return
    const keys = new Set(verifyAll.map(seenKey))
    if (knownUploads.current) {
      const fresh = verifyAll.filter((o) => !knownUploads.current!.has(seenKey(o)))
      if (fresh.length) {
        ding()
        setAnnounce(`إيصال جديد لطلب ${fresh[0]!.code}`)
      }
    }
    knownUploads.current = keys
  }, [verifyAll, loaded, ding])

  useEffect(() => {
    if (!unseenCount) return
    const t = setInterval(() => ding(), 12_000)
    return () => clearInterval(t)
  }, [unseenCount, ding])

  useEffect(() => {
    const n = verifyAll.length
    document.title = (n ? `(${n}) ` : '') + 'بلدنا — الكاشير'
  }, [verifyAll.length])

  // Sticky header height drives the board height and the calls popover position.
  useEffect(() => {
    const el = chromeRef.current
    if (!el) return
    const set = () => rootRef.current?.style.setProperty('--chrome-h', `${el.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---------- toast ----------
  const showToast = useCallback((msg: string, undo?: () => void, err = false) => {
    setToast({ id: Date.now() + Math.random(), msg, undo, err })
    setToastOn(true)
  }, [])
  useEffect(() => {
    showToastRef.current = showToast
  }, [showToast])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToastOn(false), UNDO_MS)
    return () => clearTimeout(t)
  }, [toast])

  // ---------- actions ----------
  const clearOverlay = useCallback(
    (code: string) =>
      setOverlay((prev) => {
        if (!(code in prev)) return prev
        const next = { ...prev }
        delete next[code]
        return next
      }),
    [],
  )

  const send = useCallback(
    (code: string, action: CashierAction, body: unknown, keepalive = false) =>
      source
        .act(code, action, body, { keepalive })
        .then((o) => {
          upsert(o)
          clearOverlay(code)
        })
        .catch((e: unknown) => {
          clearOverlay(code)
          if (onAuthError(e)) return
          showToast(
            `${code}: ${e instanceof Error && e.message ? e.message : 'ما زبطت، جرّب كمان مرة'}`,
            undefined,
            true,
          )
          reload()
        }),
    [source, upsert, clearOverlay, onAuthError, showToast, reload],
  )

  /** Show the change now, send it after the undo window. */
  const deferred = useCallback(
    (o: StaffOrder, action: CashierAction, body: unknown, optimistic: StaffOrder, msg: string, onUndo?: () => void) => {
      const code = o.code
      const prevTimer = pending.current.get(code)
      if (prevTimer) clearTimeout(prevTimer.timer)
      setOverlay((prev) => ({ ...prev, [code]: optimistic }))
      const run = (keepalive = false) => {
        pending.current.delete(code)
        return send(code, action, body, keepalive)
      }
      pending.current.set(code, { timer: setTimeout(() => void run(), UNDO_MS), run })
      showToast(msg, () => {
        const p = pending.current.get(code)
        if (!p) return
        clearTimeout(p.timer)
        pending.current.delete(code)
        clearOverlay(code)
        onUndo?.()
        setAnnounce(`تراجعنا عن ${code}`)
      })
    },
    [send, showToast, clearOverlay],
  )

  // Leaving the page must not lose a confirmation that is still in its undo window.
  useEffect(() => {
    const map = pending.current
    const flush = () => {
      for (const p of [...map.values()]) {
        clearTimeout(p.timer)
        void p.run(true)
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  const stampNow = () => new Date().toISOString()

  const nextAfter = useCallback(
    (code: string) => {
      const q = byLane.verify
      const i = q.findIndex((o) => o.code === code)
      return q[i + 1]?.code ?? q[i - 1]?.code ?? null
    },
    [byLane.verify],
  )

  const leaveSheetFor = useCallback(
    (code: string) => {
      if (sheet.code !== code) return
      const next = nextAfter(code)
      if (next) {
        setSheet({ code: next, open: true })
        const o = all[next]
        if (o) setSeen((p) => ({ ...p, [seenKey(o)]: true }))
      } else closeSheet()
    },
    [sheet.code, nextAfter, all],
  )

  const confirmPay = useCallback(
    (code: string) => {
      const o = all[code]
      if (!o || o.status !== 'payment_submitted') return
      const waiting = o.type === 'preorder' && !o.timestamps.arrivedAt
      leaveSheetFor(code)
      deferred(
        o,
        'confirm_payment',
        {},
        { ...o, status: 'confirmed', timestamps: { ...o.timestamps, confirmedAt: stampNow() } },
        waiting
          ? `${code} مدفوع، بيستنى وصول الزبون`
          : o.payLater
            ? `${code} راح للمطبخ، بيدفع بعد الأكل`
            : `${code} راح للمطبخ`,
      )
      setAnnounce(`تم تأكيد ${code}`)
    },
    [all, deferred, leaveSheetFor],
  )

  const openReject = useCallback(
    (code: string) => {
      const o = all[code]
      if (!o || o.status !== 'payment_submitted') return
      const reason = dupOf(o) ? 'dup' : null
      setRej({ code, reason, msg: reason ? REASONS.find((r) => r.id === reason)!.m(o) : '' })
    },
    [all, dupOf],
  )

  const doReject = useCallback(() => {
    if (!rej) return
    const o = all[rej.code]
    const msg = rej.msg.trim()
    if (!o || msg.length < 2) return
    const r = REASONS.find((x) => x.id === rej.reason)
    const title = r && r.id !== 'other' ? r.t : msg.slice(0, 24)
    setRej(null)
    leaveSheetFor(o.code)
    setRejTitle((p) => ({ ...p, [o.code]: title }))
    deferred(
      o,
      'reject_payment',
      { reason: msg },
      { ...o, status: 'rejected', rejectReason: msg, timestamps: { ...o.timestamps, rejectedAt: stampNow() } },
      `${o.code} مرفوض، السبب وصل الزبون`,
    )
    setAnnounce(`تم رفض ${o.code}`)
  }, [rej, all, deferred, leaveSheetFor])

  const [spamCode, setSpamCode] = useState<string | null>(null)
  const doSpam = useCallback(() => {
    const code = spamCode
    setSpamCode(null)
    setRej(null)
    if (!code) return
    leaveSheetFor(code)
    void send(code, 'mark_spam', {})
    showToast(`${code}: انلغى كطلب وهمي، والرقم والجهاز محظورين يوم`)
  }, [spamCode, leaveSheetFor, send, showToast])

  const arrived = useCallback(
    (code: string) => {
      const o = all[code]
      if (!o) return
      setOverlay((p) => ({ ...p, [code]: { ...o, timestamps: { ...o.timestamps, arrivedAt: stampNow() } } }))
      void send(code, 'arrived', {})
      showToast(`${code}: الزبون وصل، المطبخ بلّش`)
    },
    [all, send, showToast],
  )

  const handed = useCallback(
    (code: string) => {
      const o = all[code]
      if (!o || o.status !== 'ready') return
      deferred(
        o,
        'handover',
        {},
        {
          ...o,
          status: o.type === 'dine_in' ? 'served' : 'picked_up',
          timestamps: { ...o.timestamps, completedAt: stampNow() },
        },
        `${code} انسلّم`,
      )
    },
    [all, deferred],
  )

  const recordPayment = useCallback(
    (code: string, via: PaidVia) => {
      const o = all[code]
      setPayCode(null)
      if (!o || !owesPayment(o)) return
      deferred(
        o,
        'record_payment',
        { via },
        { ...o, paidVia: via, timestamps: { ...o.timestamps, paidAt: stampNow() } },
        `${code} دفع ${money(o.total)}₪ ${PAID_VIA_LABEL_AR[via]}`,
      )
      setAnnounce(`تم تسجيل دفع ${code}`)
    },
    [all, deferred],
  )

  const resolveCall = useCallback(
    (id: string) => {
      setCalls((p) => p.filter((c) => c.id !== id))
      source.resolveCall(id).catch((e: unknown) => {
        if (onAuthError(e)) return
        showToast('ما قدرنا نسكّر النداء، جرّب كمان مرة', undefined, true)
        reload()
      })
    },
    [source, onAuthError, showToast, reload],
  )

  // ---------- sheet ----------
  const sheetOrder = sheet.code ? (all[sheet.code] ?? null) : null
  const sheetOn = sheet.open && sheetOrder?.status === 'payment_submitted'
  const confirmBtn = useRef<HTMLButtonElement>(null)

  const openSheet = (code: string) => {
    const o = all[code]
    if (!o) return
    lastFocus.current = document.activeElement as HTMLElement | null
    setSeen((p) => ({ ...p, [seenKey(o)]: true }))
    setSheet({ code, open: true })
  }
  function closeSheet() {
    setSheet((p) => ({ ...p, open: false }))
    const el = lastFocus.current
    if (el && document.contains(el)) el.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!sheetOn) return
    const t = setTimeout(() => confirmBtn.current?.focus({ preventScroll: true }), 50)
    return () => clearTimeout(t)
  }, [sheetOn, sheet.code])

  const navSheet = (dir: number) => {
    const q = byLane.verify
    const i = q.findIndex((o) => o.code === sheet.code) + dir
    const o = q[i]
    if (!o) return
    setSeen((p) => ({ ...p, [seenKey(o)]: true }))
    setSheet({ code: o.code, open: true })
  }

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lb) return setLb(null)
        if (payCode) return setPayCode(null)
        if (rej) return setRej(null)
        if (callsOpen) return setCallsOpen(false)
        if (sheetOn) closeSheet()
        return
      }
      if (!sheetOn || rej || lb || payCode || !sheet.code) return
      const t = e.target as HTMLElement
      const tag = (t.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Enter' && !t.closest?.('button:not([data-act="confirm"]), a')) {
        e.preventDefault()
        confirmPay(sheet.code)
      } else if (e.key === 'r' || e.key === 'R' || e.key === 'ق') {
        e.preventDefault()
        openReject(sheet.code)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Calls popover: a tap anywhere else closes it.
  useEffect(() => {
    if (!callsOpen) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (!t.closest?.('[data-callpop], [data-callsbtn]')) setCallsOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [callsOpen])

  // ---------- render ----------
  const card = (o: StaffOrder) => {
    const l = laneOf(o)!
    const unseen = l === 'verify' && !seen[seenKey(o)]
    let flag: React.ReactNode = null
    if (l === 'verify') {
      flag = o.payLater ? (
        <span className={cx(s.flag, s.info)}>بيدفع بعد الأكل</span>
      ) : dupOf(o) ? (
        <span className={cx(s.flag, s.bad)}>
          <Icon name="copy" size="sm" />
          إيصال مكرر
        </span>
      ) : isResubmit(o) ? (
        <span className={cx(s.flag, s.warn)}>رفع جديد</span>
      ) : isManual(o) ? (
        <span className={cx(s.flag, s.info)}>بدون صورة</span>
      ) : null
    }
    if (o.status === 'rejected')
      flag = (
        <span className={cx(s.flag, s.bad)} title={o.rejectReason ?? undefined}>
          <span>مرفوض: {rejTitle[o.code] ?? o.rejectReason ?? ''}</span>
        </span>
      )
    const waiting = l === 'kitchen' && isWaiting(o)
    if (waiting) flag = <span className={cx(s.flag, s.info)}>بانتظار وصول الزبون</span>
    const owes = l !== 'verify' && owesPayment(o)
    const served = o.status === 'served'
    if (owes && !flag) flag = <span className={cx(s.flag, s.warn)}>لسا ما دفع</span>

    let time: React.ReactNode = null
    if (l === 'verify')
      time = (
        <span className={cx(s.meta, isLate(o, now) && s.late)}>
          <Icon name="clock" size="sm" />
          <span>{fmtAgo(now - uploadedAt(o))}</span>
        </span>
      )
    if (o.status === 'pending_payment') {
      const left = Date.parse(o.paymentDeadline) - now
      time = (
        <span className={cx(s.meta, left < 5 * 60_000 && s.late)}>
          <Icon name="hour" size="sm" />
          {left > 0 ? `بيلغى بعد ${fmtMin(left)}` : 'انتهى الوقت'}
        </span>
      )
    }
    if (l === 'kitchen' && !waiting)
      time = (
        <span className={s.meta}>
          <Icon name="clock" size="sm" />
          من {fmtMin(now - kitchenSince(o))}
        </span>
      )
    if (l === 'ready')
      time = (
        <span className={s.meta}>
          <Icon name="clock" size="sm" />
          {served
            ? `انقدّم من ${fmtMin(now - Date.parse(o.timestamps.completedAt ?? o.timestamps.createdAt))}`
            : `من ${fmtMin(now - readySince(o))}`}
        </span>
      )

    let acts: React.ReactNode = null
    if (waiting && o.actions.includes('arrived'))
      acts = (
        <span className={s.acts}>
          <button className={cx(s.btn, s.softAcc)} onClick={() => arrived(o.code)}>
            وصل الزبون
          </button>
        </span>
      )
    if (l === 'ready' && served)
      acts = (
        <span className={s.acts}>
          <button className={cx(s.btn, s.softAcc)} onClick={() => setPayCode(o.code)}>
            <Icon name="check" size="sm" />
            تم الدفع
          </button>
        </span>
      )
    else if (l === 'ready')
      acts = (
        <span className={s.acts}>
          <button className={cx(s.btn, s.softOk)} onClick={() => handed(o.code)}>
            <Icon name="check" size="sm" />
            {o.type === 'dine_in' ? 'انقدّم' : 'استلم'}
          </button>
        </span>
      )
    if (l === 'pay' && o.actions.includes('mark_spam'))
      acts = (
        <span className={s.acts}>
          <button className={cx(s.btn, s.ghost)} onClick={() => setSpamCode(o.code)}>
            وهمي؟
          </button>
        </span>
      )
    if (l === 'pay' && source.demoUpload)
      acts = (
        <span className={s.acts}>
          <button
            className={cx(s.btn, s.ghost)}
            title="محاكاة: الزبون رفع إيصال"
            onClick={() => source.demoUpload!(o.code)}
          >
            محاكاة رفع
          </button>
        </span>
      )

    const inner = (
      <>
        <span className={s.r1}>
          <span className={s.code}>{o.code}</span>
          <span className={s.who}>{who(o)}</span>
          <span className={s.amt}>{money(o.total)}₪</span>
        </span>
        <span className={s.items}>{itemsText(o)}</span>
        <span className={s.r3}>
          {unseen && <span className={s.newdot}>جديد</span>}
          {!o.payLater && <span className={cx(s.pm, s[o.paymentMethod])}>{PAY_LABEL[o.paymentMethod]}</span>}
          {time}
          {flag}
          {acts}
        </span>
      </>
    )
    return l === 'verify' ? (
      <button
        key={o.code}
        className={cx(s.card, unseen && s.unseen)}
        onClick={() => openSheet(o.code)}
        aria-label={`افتح ${o.code} للتأكيد`}
      >
        {inner}
      </button>
    ) : (
      <article key={o.code} className={s.card}>
        {inner}
      </article>
    )
  }

  const verifyQueue = byLane.verify
  const sheetIdx = sheet.code ? verifyQueue.findIndex((o) => o.code === sheet.code) : -1

  return (
    <div className={s.root} ref={rootRef}>
      <div className={s.chrome} ref={chromeRef}>
        <header className={s.top}>
          <div className={s.brand}>
            <span className={s.mk} aria-hidden="true">
              ب
            </span>
            <span className={s.nm}>
              بلدنا<small>الكاشير</small>
            </span>
          </div>
          <span className={cx(s.live, !live && s.off)}>
            <i aria-hidden="true" />
            {live ? 'متصل' : 'مش متصل'}
          </span>
          {isMock && <span className={s.demoTag}>تجريبي</span>}
          <label className={s.search}>
            <Icon name="search" />
            <span className={s.sr}>بحث</span>
            <input
              type="search"
              placeholder="رقم الطلب، الاسم، الجوال أو الطاولة"
              autoComplete="off"
              value={f.q}
              onChange={(e) => setF((p) => ({ ...p, q: e.target.value }))}
            />
          </label>
          <span className={s.sp} />
          <button
            className={s.tbtn}
            data-callsbtn
            aria-haspopup="true"
            aria-expanded={callsOpen}
            onClick={() => setCallsOpen((v) => !v)}
          >
            <Icon name="hand" />
            <span className={s.tx}>نداءات</span>
            {calls.length > 0 && <span className={s.n}>{calls.length}</span>}
          </button>
          <button
            className={s.tbtn}
            aria-pressed={sound}
            title="صوت التنبيه"
            onClick={() => {
              const on = !sound
              setSound(on)
              if (on) ding(true)
            }}
          >
            <Icon name={sound ? 'vol' : 'volx'} />
            <span className={s.tx}>الصوت</span>
          </button>
          {payLaterOn !== null && (
            <button
              className={s.tbtn}
              aria-pressed={payLaterOn}
              title={
                payLaterOn ? 'الدفع بعد الأكل مفتوح للطاولات (اكبس لتسكيره)' : 'الدفع بعد الأكل مسكّر (اكبس لفتحه)'
              }
              onClick={togglePayLater}
            >
              <Icon name="plate" />
              <span className={s.tx}>بعد الأكل</span>
            </button>
          )}
          {source.demoNewOrder && (
            <button className={s.tbtn} title="يجيب طلب تجريبي عشان تجرب" onClick={() => source.demoNewOrder!(true)}>
              <Icon name="plus" />
              <span className={s.tx}>طلب تجريبي</span>
            </button>
          )}
          <button
            className={s.tbtn}
            title={`خروج (${session.staff.name})`}
            aria-label="خروج"
            onClick={async () => {
              // Send what is still in its undo window while the session is valid, then log out.
              await Promise.all(
                [...pending.current.values()].map((p) => {
                  clearTimeout(p.timer)
                  return p.run()
                }),
              )
              await logout(session)
              router.replace(loginHref)
            }}
          >
            <Icon name="logout" />
          </button>
        </header>
        <div className={s.filters}>
          <div className={s.fgroup} role="group" aria-label="طريقة الدفع">
            <span className={s.lbl}>الدفع</span>
            <Chip on={f.pay === 'all'} onClick={() => setF((p) => ({ ...p, pay: 'all' }))}>
              الكل
            </Chip>
            {(['bop', 'palpay'] as const).map((m) => (
              <Chip key={m} on={f.pay === m} onClick={() => setF((p) => ({ ...p, pay: m }))}>
                <span className={cx(s.pm, s[m], s.inherit)}>{PAY_LABEL[m]}</span>{' '}
                <span className={s.c}>{counts[m]}</span>
              </Chip>
            ))}
          </div>
          <span className={s.fdiv} aria-hidden="true" />
          <div className={s.fgroup} role="group" aria-label="نوع الطلب">
            <span className={s.lbl}>النوع</span>
            <Chip on={f.type === 'all'} onClick={() => setF((p) => ({ ...p, type: 'all' }))}>
              الكل
            </Chip>
            {(
              [
                ['dine_in', 'طاولة'],
                ['pickup', 'استلام'],
                ['preorder', 'قبل ما توصل'],
              ] as const
            ).map(([t, label]) => (
              <Chip key={t} on={f.type === t} onClick={() => setF((p) => ({ ...p, type: t }))}>
                <Icon name={TYPE_ICON[t]} />
                {label} <span className={s.c}>{counts[t]}</span>
              </Chip>
            ))}
          </div>
          <div className={s.shift}>
            <span>
              متوسط التأكيد <b className={s.num}>{avgConfirm}</b>
            </span>
            <span>
              مُسلّم اليوم <b className={s.num}>{doneToday}</b>
            </span>
          </div>
        </div>
      </div>

      {loadError && (
        <div className={s.banner} role="alert">
          <Icon name="alert" />
          <span>{loadError}</span>
          <button className={s.btn} onClick={reload}>
            جرّب كمان مرة
          </button>
          {!isMock && (
            <Link className={s.btn} href="/staff/login?demo=1&next=/staff/cashier">
              جرّب بالبيانات التجريبية
            </Link>
          )}
        </div>
      )}

      <main>
        <div className={s.coltabs} role="tablist" aria-label="الحالات">
          {LANES.map((l) => {
            const n = byLane[l.s].length
            return (
              <button
                key={l.s}
                className={cx(s.coltab, l.s === 'verify' && n > 0 && s.hot)}
                role="tab"
                aria-selected={lane === l.s}
                onClick={() => setLane(l.s)}
              >
                <b>{n}</b>
                {l.t}
              </button>
            )
          })}
        </div>
        <div className={s.board} aria-busy={!loaded}>
          {LANES.map((l) => {
            const list = byLane[l.s]
            return (
              <section key={l.s} className={cx(s.col, lane === l.s && s.on)} data-s={l.s} aria-label={l.t}>
                <div className={s.colH}>
                  <span className={s.bar} aria-hidden="true" />
                  <span>
                    <span className={s.t}>{l.t}</span>
                    <span className={s.sub}>{l.sub}</span>
                  </span>
                  <span className={cx(s.cnt, list.length > 0 && s.has)}>{list.length}</span>
                </div>
                <div className={s.colB}>
                  {list.length ? (
                    list.map(card)
                  ) : (
                    <div className={s.empty}>
                      <Icon name="done" />
                      {loaded ? l.empty : 'عم نجيب الطلبات…'}
                    </div>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </main>

      {/* ---------- verification sheet ---------- */}
      <div className={cx(s.scrim, sheetOn && s.on)} onClick={closeSheet} aria-hidden="true" />
      <aside
        className={cx(s.sheet, sheetOn && s.on)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheetTtl"
        inert={!sheetOn}
      >
        <div className={s.sheetH}>
          <span className={s.ttl} id="sheetTtl">
            تأكيد الدفع
          </span>
          <div className={s.nav}>
            {verifyQueue.length > 1 && sheetIdx > -1 && (
              <>
                <button
                  className={cx(s.btn, s.ghost, s.iconBtn)}
                  aria-label="السابق"
                  disabled={sheetIdx <= 0}
                  onClick={() => navSheet(-1)}
                >
                  <Icon name="chevR" />
                </button>
                <span className={s.num}>
                  {sheetIdx + 1} من {verifyQueue.length}
                </span>
                <button
                  className={cx(s.btn, s.ghost, s.iconBtn)}
                  aria-label="التالي"
                  disabled={sheetIdx >= verifyQueue.length - 1}
                  onClick={() => navSheet(1)}
                >
                  <Icon name="chevL" />
                </button>
              </>
            )}
          </div>
          <button className={cx(s.btn, s.ghost, s.iconBtn)} aria-label="سكّر" onClick={closeSheet}>
            <Icon name="x" />
          </button>
        </div>
        <div className={s.sheetB}>
          {sheetOrder && (
            <VerifyPanel
              o={sheetOrder}
              now={now}
              dup={dupOf(sheetOrder)}
              typed={typedRef[sheetOrder.code] ?? ''}
              onTyped={(v) => setTypedRef((p) => ({ ...p, [sheetOrder.code]: v }))}
              receiptSrc={sheetOrder.receiptUrl ? source.receiptSrc(sheetOrder.receiptUrl) : null}
              onZoom={() => setLb({ code: sheetOrder.code, zoom: false })}
            />
          )}
        </div>
        <div className={s.sheetF}>
          {sheetOrder && (
            <div className={s.vpActs}>
              <button className={cx(s.btn, s.bad, s.big)} onClick={() => openReject(sheetOrder.code)}>
                رفض
              </button>
              <button
                ref={confirmBtn}
                data-act="confirm"
                className={cx(s.btn, s.ok, s.big)}
                onClick={() => confirmPay(sheetOrder.code)}
              >
                <Icon name="check" />
                {sheetOrder.payLater ? 'اقبل الطلب، ابعت للمطبخ' : 'تم الدفع، ابعت للمطبخ'}
              </button>
            </div>
          )}
        </div>
      </aside>

      {spamCode && all[spamCode] && (
        <SpamDialog order={all[spamCode]!} onClose={() => setSpamCode(null)} onConfirm={doSpam} />
      )}

      {/* ---------- reject dialog ---------- */}
      {rej && all[rej.code] && (
        <RejectDialog
          rej={rej}
          order={all[rej.code]!}
          onChange={setRej}
          onClose={() => setRej(null)}
          onSpam={all[rej.code]!.actions.includes('mark_spam') ? () => setSpamCode(rej.code) : undefined}
          onSubmit={doReject}
        />
      )}

      {/* ---------- record a pay-after-eating payment ---------- */}
      {payCode && all[payCode] && (
        <PayDialog
          order={all[payCode]!}
          onPick={(via) => recordPayment(payCode, via)}
          onClose={() => setPayCode(null)}
        />
      )}

      {/* ---------- receipt lightbox ---------- */}
      {lb && all[lb.code]?.receiptUrl && (
        <div className={cx(s.lightbox, lb.zoom && s.z2)} role="dialog" aria-modal="true" aria-label="صورة الإيصال">
          <div className={s.lbH}>
            <b>
              إيصال <span className={s.ltr}>{lb.code}</span> · {PAY_LABEL[all[lb.code]!.paymentMethod]}
            </b>
            <span className={s.sp} />
            <AutoFocusButton className={s.tbtn} onClick={() => setLb({ ...lb, zoom: !lb.zoom })}>
              <Icon name="zoom" />
              {lb.zoom ? 'صغّر' : 'تكبير'}
            </AutoFocusButton>
            <button className={s.tbtn} aria-label="سكّر" onClick={() => setLb(null)}>
              <Icon name="x" />
            </button>
          </div>
          <div className={s.lbB} onClick={(e) => e.target === e.currentTarget && setLb(null)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, expiring API URL */}
            <img
              className={s.lbImg}
              src={source.receiptSrc(all[lb.code]!.receiptUrl!)}
              alt={`إيصال الطلب ${lb.code}`}
              onClick={() => setLb({ ...lb, zoom: !lb.zoom })}
            />
          </div>
        </div>
      )}

      {/* ---------- table calls ---------- */}
      {callsOpen && (
        <div className={s.callpop} data-callpop>
          <h3>نداءات الطاولات</h3>
          {calls.length ? (
            calls.map((c) => (
              <div className={s.call} key={c.id}>
                <span>
                  طاولة {c.tableNumber} · {CALL_TEXT[c.type]}
                  <small>قبل {fmtAgo(now - Date.parse(c.createdAt))}</small>
                </span>
                <button className={cx(s.btn, s.softOk)} onClick={() => resolveCall(c.id)}>
                  تم
                </button>
              </div>
            ))
          ) : (
            <div className={s.empty}>
              <Icon name="done" />
              ما في نداءات
            </div>
          )}
        </div>
      )}

      <div className={cx(s.toast, toastOn && s.on, toast?.err && s.err)} role="status" aria-live="polite">
        <span>{toast?.msg}</span>
        {toast?.undo && toastOn && (
          <button
            className={s.btn}
            onClick={() => {
              toast.undo?.()
              setToastOn(false)
            }}
          >
            <Icon name="undo" size="sm" />
            تراجع
          </button>
        )}
      </div>
      <div className={s.sr} role="status" aria-live="polite" aria-atomic="true">
        {announce}
      </div>
    </div>
  )
}

function PayDialog({
  order,
  onPick,
  onClose,
}: {
  order: StaffOrder
  onPick: (via: PaidVia) => void
  onClose: () => void
}) {
  return (
    <div className={s.dlg} role="dialog" aria-modal="true" aria-labelledby="payTtl">
      <div className={cx(s.scrim, s.on)} onClick={onClose} aria-hidden="true" />
      <div className={s.dlgBox}>
        <div className={s.dlgH}>
          <h2 id="payTtl">
            سجّل دفع <span className={s.ltr}>{order.code}</span>
          </h2>
          <button className={cx(s.btn, s.ghost, s.iconBtn)} aria-label="سكّر" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className={s.dlgB}>
          <div className={s.due}>
            <span className={s.l}>{who(order)} · المبلغ</span>
            <span className={s.amt}>
              {money(order.total)}
              <small>₪</small>
            </span>
          </div>
          <div className={s.payVia}>
            {(['cash', 'bop', 'palpay'] as const).map((v, i) => (
              <PayViaButton key={v} first={i === 0} onClick={() => onPick(v)}>
                {v !== 'cash' && <span className={cx(s.pm, s[v], s.inherit)} />}
                {PAID_VIA_LABEL_AR[v]}
              </PayViaButton>
            ))}
          </div>
          <span className={s.lbl2}>التحويل لازم تشوفه بتطبيق البنك قبل ما تسجّله.</span>
        </div>
      </div>
    </div>
  )
}

function PayViaButton({ first, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { first: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (first) ref.current?.focus()
  }, [first])
  return <button ref={ref} className={cx(s.btn, s.big)} {...props} />
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={s.chip} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

function AutoFocusButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return <button ref={ref} {...props} />
}

function VerifyPanel({
  o,
  now,
  dup,
  typed,
  onTyped,
  receiptSrc,
  onZoom,
}: {
  o: StaffOrder
  now: number
  dup: string | null
  typed: string
  onTyped: (v: string) => void
  receiptSrc: string | null
  onZoom: () => void
}) {
  const late = isLate(o, now)
  const shownRef = o.paymentRef ? o.paymentRef.replace(/\D/g, '').slice(-4) || o.paymentRef : null
  return (
    <div className={s.vp}>
      <div className={s.vpH}>
        <span className={s.code}>{o.code}</span>
        <span className={s.meta}>
          <Icon name={TYPE_ICON[o.type]} size="sm" />
          {who(o)}
          {o.type === 'pickup' && o.pickupTime ? ` · ${typeText(o)}` : ''}
        </span>
        {o.phone && <span className={cx(s.meta, s.ltr, s.num)}>{o.phone}</span>}
        <span className={cx(s.meta, late && s.late)}>
          <Icon name="clock" size="sm" />
          <span>{fmtAgo(now - uploadedAt(o))}</span>
        </span>
      </div>
      {dup && (
        <div className={cx(s.alert, s.bad)}>
          <Icon name="copy" />
          <span>
            رقم العملية المنتهي بـ <span className={s.ltr}>{shownRef ?? typed}</span> استُخدم بطلب{' '}
            <span className={s.ltr}>{dup}</span> اليوم. تأكد قبل ما توافق.
          </span>
        </div>
      )}
      {isResubmit(o) && (
        <div className={cx(s.alert, s.warn)}>
          <Icon name="undo" />
          <span>رفع جديد بعد رفض سابق، تأكد إنه الإيصال تغيّر.</span>
        </div>
      )}
      <div className={s.vpGrid}>
        <div>
          {o.payLater ? (
            <div className={s.manual}>
              <Icon name="plate" size="lg" />
              <b>الزبون اختار يدفع بعد الأكل</b>
              <span>اقبل الطلب ليروح للمطبخ، وسجّل الدفع لما يدفع (كاش أو تحويل).</span>
            </div>
          ) : receiptSrc ? (
            <button className={s.rcptWrap} onClick={onZoom} aria-label="كبّر صورة الإيصال">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed, expiring API URL */}
              <img className={s.rcptImg} src={receiptSrc} alt={`إيصال الطلب ${o.code}`} />
              <span className={s.zoomhint}>
                <Icon name="zoom" size="sm" />
                كبّر
              </span>
            </button>
          ) : (
            <div className={s.manual}>
              <Icon name="type" size="lg" />
              <b>الزبون ضغط &quot;دفعت&quot; بدون صورة</b>
              <span>دوّر على التحويل باسم المحوِّل والمبلغ بتطبيق {PAY_LABEL[o.paymentMethod]}</span>
            </div>
          )}
        </div>
        <div className={s.side}>
          <div className={s.due}>
            <span className={s.l}>
              {o.payLater
                ? 'المبلغ اللي رح يدفعه بعد الأكل'
                : `المبلغ المطلوب، قارنه بتطبيق ${PAY_LABEL[o.paymentMethod]}`}
            </span>
            <span className={s.amt}>
              {money(o.total)}
              <small>₪</small>
            </span>
          </div>
          <div className={s.facts} hidden={o.payLater}>
            <div className={s.fact}>
              <span className={s.k}>اسم المحوِّل</span>
              <span className={s.v}>{o.paymentSender ?? '—'}</span>
            </div>
            {shownRef ? (
              <div className={s.fact}>
                <span className={s.k}>آخر 4 أرقام</span>
                <span className={cx(s.v, s.ltr, s.digits)}>{shownRef}</span>
              </div>
            ) : (
              <div className={s.fact}>
                <label className={s.k} htmlFor={`ref-${o.code}`}>
                  آخر 4 أرقام<small>اختياري، بيكشف الإيصال المكرر</small>
                </label>
                <input
                  id={`ref-${o.code}`}
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="····"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => onTyped(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </div>
            )}
          </div>
          <div className={s.lines}>
            {o.items.map((i, n) => {
              const sub = [i.variantLabel, ...i.addons.map((a) => `+ ${a.name}`), i.note].filter(Boolean).join(' · ')
              return (
                <div className={s.ln} key={`${i.variantId}-${n}`}>
                  <span className={s.q}>{i.qty}</span>
                  <span>
                    <b>{i.nameAr}</b>
                    {sub && <small>{sub}</small>}
                  </span>
                  <span className={cx(s.p, s.num)}>{money(i.lineTotal)}₪</span>
                </div>
              )
            })}
          </div>
          {o.note && (
            <div className={s.note}>
              <Icon name="msg" />
              <span>{o.note}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function RejectDialog({
  rej,
  order,
  onChange,
  onClose,
  onSubmit,
  onSpam,
}: {
  rej: Rej
  order: StaffOrder
  onChange: (r: Rej) => void
  onClose: () => void
  onSubmit: () => void
  /** «طلب وهمي»: offered while the order is unpaid. */
  onSpam?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const msgRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLInputElement>('input:checked') ?? box.current?.querySelector('input')
    el?.focus()
  }, [])
  const msg = rej.msg.trim()
  return (
    <div className={s.dlg} role="dialog" aria-modal="true" aria-labelledby="rejTtl">
      <div className={cx(s.scrim, s.on)} onClick={onClose} aria-hidden="true" />
      <div className={s.dlgBox} ref={box}>
        <div className={s.dlgH}>
          <h2 id="rejTtl">ليش رافض الدفع؟</h2>
          <button className={cx(s.btn, s.ghost, s.iconBtn)} aria-label="سكّر" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className={s.dlgB}>
          <div className={s.reasons} role="radiogroup" aria-label="سبب الرفض">
            {REASONS.map((r) => (
              <label className={s.reason} key={r.id}>
                <input
                  type="radio"
                  name="rsn"
                  value={r.id}
                  checked={rej.reason === r.id}
                  onChange={() => {
                    onChange({ ...rej, reason: r.id, msg: r.m(order) })
                    if (r.id === 'other') setTimeout(() => msgRef.current?.focus(), 0)
                  }}
                />
                {r.t}
              </label>
            ))}
          </div>
          <label className={s.lbl2} htmlFor="custMsg">
            الرسالة اللي بتوصل الزبون، بتقدر تعدّلها
          </label>
          <textarea
            ref={msgRef}
            className={s.custmsg}
            id="custMsg"
            maxLength={200}
            value={rej.msg}
            onChange={(e) => onChange({ ...rej, msg: e.target.value })}
          />
          <div className={s.phonePrev} aria-hidden="true">
            <span className={s.lbl2}>هيك بتبين عند الزبون</span>
            <div className={s.bub}>
              <b>
                ما تأكد الدفع لطلب <span className={s.ltr}>{order.code}</span>
              </b>
              <span>{msg || '…'}</span>
              <span className={s.hint}>ارفع الإيصال من جديد من صفحة الطلب.</span>
            </div>
          </div>
        </div>
        <div className={s.dlgF}>
          {onSpam && (
            <button className={cx(s.btn, s.ghost, s.bad)} onClick={onSpam}>
              طلب وهمي؟
            </button>
          )}
          <button className={s.btn} onClick={onClose}>
            رجوع
          </button>
          <button className={cx(s.btn, s.bad, s.solid, s.big)} disabled={msg.length < 2} onClick={onSubmit}>
            ارفض وابعت السبب
          </button>
        </div>
      </div>
    </div>
  )
}
