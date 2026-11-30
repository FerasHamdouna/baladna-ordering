'use client'

import type { KitchenOrder, StaffOrder } from '@baladna/shared'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiRequestError } from '@/lib/api'
import s from '../cashier/cashier.module.css'
import { Icon } from '../cashier/Icon'
import { UNDO_MS, clockOf } from '../cashier/model'
import { useChime } from '../cashier/useChime'
import { logout, useStaffSession, type StaffSession } from '../session'
import { createKitchenSource, type KitchenAction } from './apiSource'
import k from './kitchen.module.css'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const LOGIN_HREF = '/staff/login?next=/staff/kitchen'
const MIN = 60_000
/** Timer colours (minutes since the order reached the kitchen). */
const WARN_MIN = 8
const LATE_MIN = 15

type Col = 'confirmed' | 'preparing' | 'ready'
const COLS: { s: Col; t: string; sub: string; empty: string }[] = [
  { s: 'confirmed', t: 'جديد', sub: 'مدفوع، ما بلّشناه', empty: 'ما في طلبات جديدة' },
  { s: 'preparing', t: 'بيتجهّز', sub: 'عالنار هلأ', empty: 'ولا طلب عالنار' },
  { s: 'ready', t: 'جاهز', sub: 'بستنى التسليم', empty: 'فاضي' },
]
const isCol = (st: string): st is Col => st === 'confirmed' || st === 'preparing' || st === 'ready'

type Toast = { id: number; msg: string; undo?: () => void; err?: boolean }

export function KitchenScreen() {
  const router = useRouter()
  const session = useStaffSession()

  useEffect(() => {
    if (session === null) router.replace(LOGIN_HREF)
  }, [session, router])

  if (!session) return <div className={s.root} aria-busy="true" />
  if (session.mode !== 'api' || (session.staff.role !== 'kitchen' && session.staff.role !== 'admin')) {
    return <WrongRole session={session} />
  }
  return <Board key={session.token} session={session} />
}

function WrongRole({ session }: { session: StaffSession }) {
  const router = useRouter()
  return (
    <div className={s.root}>
      <div className={s.banner} role="alert">
        <Icon name="alert" />
        <span>
          {session.mode === 'mock'
            ? 'شاشة المطبخ بتشتغل عالطلبات الحقيقية بس.'
            : 'هالشاشة للمطبخ والمدير بس. انت داخل بحساب الكاشير.'}
        </span>
        <button className={s.btn} onClick={() => router.replace('/staff/cashier')}>
          شاشة الكاشير
        </button>
        <button
          className={s.btn}
          onClick={async () => {
            await logout(session)
            router.replace(LOGIN_HREF)
          }}
        >
          خروج
        </button>
      </div>
    </div>
  )
}

/** When the clock starts: payment confirmed, or (preorder) the customer walked in. */
const startedAt = (o: KitchenOrder) => {
  const c = o.confirmedAt ? Date.parse(o.confirmedAt) : 0
  const a = o.type === 'preorder' && o.arrivedAt ? Date.parse(o.arrivedAt) : 0
  return Math.max(c, a) || null
}

const mmss = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(sec / 60)
  return m >= 100 ? `${m}′` : `${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

function Where({ o }: { o: KitchenOrder }) {
  const icon = o.type === 'dine_in' ? 'dine' : o.type === 'pickup' ? 'bag' : 'pin'
  const label =
    o.type === 'dine_in'
      ? `طاولة ${o.tableNumber ?? ''}`.trim()
      : o.type === 'pickup'
        ? `استلام${o.pickupTime ? ` ${clockOf(o.pickupTime)}` : ''}`
        : 'طلب مسبق'
  return (
    <span className={k.where}>
      <Icon name={icon} />
      <span>{label}</span>
      {o.customerName && o.type !== 'dine_in' && <span className={k.who}>· {o.customerName}</span>}
    </span>
  )
}

function Board({ session }: { session: StaffSession }) {
  const router = useRouter()
  const source = useMemo(() => createKitchenSource(session.token), [session.token])

  const [orders, setOrders] = useState<Record<string, KitchenOrder>>({})
  const [overlay, setOverlay] = useState<Record<string, KitchenOrder>>({})
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [live, setLive] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  /** server clock − device clock, so timers agree with the cashier's. */
  const [skew, setSkew] = useState(0)
  const [col, setCol] = useState<Col>('confirmed')
  const [ticked, setTicked] = useState<Record<string, number[]>>({})
  const [busy, setBusy] = useState<Record<string, true>>({})
  const [fresh, setFresh] = useState<Record<string, true>>({})
  const [sound, setSound] = useState(true)
  const [toast, setToast] = useState<Toast | null>(null)
  const [toastOn, setToastOn] = useState(false)
  const [announce, setAnnounce] = useState('')

  const rootRef = useRef<HTMLDivElement>(null)
  const chromeRef = useRef<HTMLDivElement>(null)
  const pending = useRef(
    new Map<string, { timer: ReturnType<typeof setTimeout>; run: (keepalive?: boolean) => Promise<void> }>(),
  )
  const ding = useChime(sound)

  // ---------- data ----------
  const put = useCallback((o: KitchenOrder) => {
    setOrders((prev) => {
      const next = { ...prev }
      if (o.inKitchen && isCol(o.status)) next[o.code] = o
      else delete next[o.code]
      return next
    })
  }, [])

  const onAuthError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiRequestError && e.status === 401) {
        void logout(session).finally(() => router.replace(LOGIN_HREF))
        return true
      }
      return false
    },
    [session, router],
  )

  const reload = useCallback(() => {
    source
      .loadBoard()
      .then((b) => {
        const next: Record<string, KitchenOrder> = {}
        for (const o of [...b.confirmed, ...b.preparing, ...b.ready]) next[o.code] = o
        setOrders(next)
        setSkew(Date.parse(b.serverTime) - Date.now())
        setLoaded(true)
        setLoadError(null)
      })
      .catch((e: unknown) => {
        if (onAuthError(e)) return
        setLoadError(e instanceof Error && e.message ? e.message : 'ما قدرنا نجيب الطلبات.')
      })
  }, [source, onAuthError])

  useEffect(() => {
    reload()
    return source.subscribe({
      order: put,
      live: setLive,
      resync: reload,
      unauthorized: () => onAuthError(new ApiRequestError(401, 'staff_auth_required', '')),
    })
  }, [source, reload, put, onAuthError])

  // Safety net for a weak line: refetch while the socket is down, and when the tablet wakes up.
  useEffect(() => {
    const t = setInterval(reload, live ? 120_000 : 20_000)
    const onVisible = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [live, reload])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // ---------- derived ----------
  const all = useMemo(() => ({ ...orders, ...overlay }), [orders, overlay])
  const byCol = useMemo(() => {
    const r: Record<Col, KitchenOrder[]> = { confirmed: [], preparing: [], ready: [] }
    for (const o of Object.values(all)) if (o.inKitchen && isCol(o.status)) r[o.status].push(o)
    const t = (o: KitchenOrder) => startedAt(o) ?? 0
    r.confirmed.sort((a, b) => t(a) - t(b))
    r.preparing.sort((a, b) => t(a) - t(b))
    r.ready.sort((a, b) => Date.parse(b.readyAt ?? '0') - Date.parse(a.readyAt ?? '0'))
    return r
  }, [all])
  const serverNow = now + skew

  // ---------- chime on new orders ----------
  const known = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!loaded) return
    const codes = new Set(Object.keys(orders))
    if (known.current) {
      const added = byCol.confirmed.filter((o) => !known.current!.has(o.code))
      if (added.length) {
        ding()
        setAnnounce(`طلب جديد ${added.map((o) => o.code).join('، ')}`)
        setFresh((p) => {
          const n = { ...p }
          for (const o of added) n[o.code] = true
          return n
        })
        const ids = added.map((o) => o.code)
        setTimeout(
          () =>
            setFresh((p) => {
              const n = { ...p }
              for (const c of ids) delete n[c]
              return n
            }),
          3000,
        )
      }
    }
    known.current = codes
  }, [orders, byCol.confirmed, loaded, ding])

  useEffect(() => {
    const n = byCol.confirmed.length
    document.title = (n ? `(${n}) ` : '') + 'بلدنا — المطبخ'
  }, [byCol.confirmed.length])

  // Sticky header height drives the board height.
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
  const setBusyFor = useCallback(
    (code: string, on: boolean) =>
      setBusy((p) => {
        const n = { ...p }
        if (on) n[code] = true
        else delete n[code]
        return n
      }),
    [],
  )

  /** Fold the action's response (a cashier-shaped order) back into the kitchen order. */
  const applyResult = useCallback(
    (code: string, r: StaffOrder) =>
      setOrders((prev) => {
        const o = prev[code]
        if (!o) return prev
        const next = { ...prev }
        const merged: KitchenOrder = {
          ...o,
          status: r.status,
          statusLabel: r.statusLabel,
          inKitchen: r.inKitchen,
          preparingAt: r.timestamps.preparingAt ?? o.preparingAt,
          readyAt: r.timestamps.readyAt ?? o.readyAt,
        }
        if (merged.inKitchen && isCol(merged.status)) next[code] = merged
        else delete next[code]
        return next
      }),
    [],
  )

  const send = useCallback(
    (code: string, action: KitchenAction, keepalive = false) => {
      setBusyFor(code, true)
      return source
        .act(code, action, { keepalive })
        .then((r) => applyResult(code, r))
        .catch((e: unknown) => {
          if (onAuthError(e)) return
          showToast(
            `${code}: ${e instanceof Error && e.message ? e.message : 'ما زبطت، جرّب كمان مرة'}`,
            undefined,
            true,
          )
          reload()
        })
        .finally(() => {
          clearOverlay(code)
          setBusyFor(code, false)
        })
    },
    [source, applyResult, onAuthError, showToast, reload, clearOverlay, setBusyFor],
  )

  const start = useCallback(
    (o: KitchenOrder) => {
      if (o.status !== 'confirmed' || busy[o.code]) return
      setOverlay((p) => ({ ...p, [o.code]: { ...o, status: 'preparing', preparingAt: new Date().toISOString() } }))
      setAnnounce(`بلّشنا ${o.code}`)
      void send(o.code, 'start')
    },
    [busy, send],
  )

  /** "Ready" tells the cashier and the customer, so it waits a few seconds for an undo. */
  const ready = useCallback(
    (o: KitchenOrder) => {
      if (o.status !== 'preparing' || busy[o.code]) return
      const code = o.code
      const prev = pending.current.get(code)
      if (prev) clearTimeout(prev.timer)
      setOverlay((p) => ({ ...p, [code]: { ...o, status: 'ready', readyAt: new Date().toISOString() } }))
      const run = (keepalive = false) => {
        pending.current.delete(code)
        return send(code, 'ready', keepalive)
      }
      pending.current.set(code, { timer: setTimeout(() => void run(), UNDO_MS), run })
      showToast(`${code} جاهز، الكاشير والزبون رح يوصلهم تنبيه`, () => {
        const p = pending.current.get(code)
        if (!p) return
        clearTimeout(p.timer)
        pending.current.delete(code)
        clearOverlay(code)
        setAnnounce(`تراجعنا عن ${code}`)
      })
    },
    [busy, send, showToast, clearOverlay],
  )

  // Leaving the page must not lose a "ready" still in its undo window.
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

  const tick = (code: string, i: number) =>
    setTicked((p) => {
      const cur = p[code] ?? []
      return { ...p, [code]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] }
    })

  // ---------- render ----------
  const ticket = (o: KitchenOrder) => {
    const t0 = startedAt(o)
    const ms = t0 ? serverNow - t0 : 0
    const mins = ms / MIN
    const done = ticked[o.code] ?? []
    return (
      <article
        key={o.code}
        className={cx(k.tk, mins >= LATE_MIN ? k.late : mins >= WARN_MIN && k.warn, fresh[o.code] && k.enter)}
        aria-label={`طلب ${o.code}`}
      >
        <div className={k.th}>
          <span className={s.code}>
            <span className={k.code}>{o.code}</span>
          </span>
          <Where o={o} />
          {t0 && (
            <span className={k.timer} title="من وقت ما وصل المطبخ">
              <Icon name="clock" size="sm" />
              {mmss(ms)}
            </span>
          )}
          {o.type === 'preorder' && o.arrivedAt && (
            <span className={k.tags}>
              <span className={cx(s.flag, s.info)}>
                <span>الزبون وصل {clockOf(o.arrivedAt)}</span>
              </span>
            </span>
          )}
        </div>
        <ul className={k.lines}>
          {o.items.map((l, i) => (
            <li key={i}>
              <button
                type="button"
                className={cx(k.ln, done.includes(i) && k.done)}
                aria-pressed={done.includes(i)}
                onClick={() => tick(o.code, i)}
              >
                <span className={k.q}>{l.qty}</span>
                <span>
                  <b>
                    {l.nameAr}
                    {l.variantLabel && <span className={k.v}> · {l.variantLabel}</span>}
                  </b>
                  {l.addons.length > 0 && <small>+ {l.addons.join('، ')}</small>}
                  {l.note && <small className={k.lnote}>« {l.note} »</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {o.note && (
          <p className={k.note}>
            <Icon name="msg" />
            <span>{o.note}</span>
          </p>
        )}
        <div className={k.tf}>
          {o.status === 'confirmed' ? (
            <button className={cx(k.go, k.start)} onClick={() => start(o)} disabled={!!busy[o.code]}>
              <Icon name="hour" />
              بلّشت
            </button>
          ) : (
            <button className={cx(k.go, k.ready)} onClick={() => ready(o)} disabled={!!busy[o.code]}>
              <Icon name="check" />
              جاهز
            </button>
          )}
        </div>
      </article>
    )
  }

  const readyRow = (o: KitchenOrder) => (
    <article key={o.code} className={k.rd} aria-label={`طلب ${o.code} جاهز`}>
      <span className={s.code}>
        <span className={k.code}>{o.code}</span>
      </span>
      <span className={k.ago}>
        {o.readyAt ? `${Math.max(0, Math.floor((serverNow - Date.parse(o.readyAt)) / MIN))} د` : ''}
      </span>
      <Where o={o} />
    </article>
  )

  return (
    <div className={s.root} ref={rootRef}>
      <div className={s.chrome} ref={chromeRef}>
        <header className={s.top}>
          <div className={s.brand}>
            <span className={s.mk} aria-hidden="true">
              ب
            </span>
            <span className={s.nm}>
              بلدنا<small>المطبخ</small>
            </span>
          </div>
          <span className={cx(s.live, !live && s.off)}>
            <i aria-hidden="true" />
            {live ? 'متصل' : 'مش متصل'}
          </span>
          <span className={s.sp} />
          <span className={k.clock} suppressHydrationWarning>
            {new Date(serverNow).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
          </span>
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
              router.replace(LOGIN_HREF)
            }}
          >
            <Icon name="logout" />
          </button>
        </header>
      </div>

      {loadError && (
        <div className={s.banner} role="alert">
          <Icon name="alert" />
          <span>{loadError}</span>
          <button className={s.btn} onClick={reload}>
            جرّب كمان مرة
          </button>
        </div>
      )}

      <main>
        <div className={k.tabs} role="tablist" aria-label="الحالات">
          {COLS.map((c) => {
            const n = byCol[c.s].length
            return (
              <button
                key={c.s}
                className={cx(k.tab, c.s === 'confirmed' && n > 0 && k.hot)}
                role="tab"
                aria-selected={col === c.s}
                onClick={() => setCol(c.s)}
              >
                <b>{n}</b>
                {c.t}
              </button>
            )
          })}
        </div>
        <div className={k.board} aria-busy={!loaded}>
          {COLS.map((c) => {
            const list = byCol[c.s]
            return (
              <section key={c.s} className={cx(k.col, col === c.s && k.on)} data-s={c.s} aria-label={c.t}>
                <div className={k.colH}>
                  <span className={k.bar} aria-hidden="true" />
                  <span>
                    <span className={k.t}>{c.t}</span>
                    <span className={k.sub}>{c.sub}</span>
                  </span>
                  <span className={cx(k.cnt, list.length > 0 && k.has)}>{list.length}</span>
                </div>
                <div className={k.colB}>
                  {list.length ? (
                    list.map(c.s === 'ready' ? readyRow : ticket)
                  ) : (
                    <div className={k.empty}>
                      <Icon name="done" />
                      {loaded ? c.empty : 'عم نجيب الطلبات…'}
                    </div>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </main>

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
            <Icon name="undo" />
            تراجع
          </button>
        )}
      </div>
      <p className={s.sr} aria-live="assertive">
        {announce}
      </p>
    </div>
  )
}
