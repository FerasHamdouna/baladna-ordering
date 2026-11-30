'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ApiRequestError } from '@/lib/api'
import { Icon } from '../cashier/Icon'
import { homeFor, logout, type StaffSession, useStaffSession } from '../session'
import { DialogHost } from './Dialog'
import { MenuTab } from './MenuTab'
import { PaymentTab } from './PaymentTab'
import { HoursTab } from './HoursTab'
import { HomeTab } from './HomeTab'
import { StaffTab } from './StaffTab'
import { RatingsTab } from './RatingsTab'
import { TablesTab } from './TablesTab'
import { type AdminApi, makeAdminApi } from './api'
import s from './admin.module.css'

const LOGIN_HREF = '/staff/login?next=/staff/admin'

const TABS = [
  { id: 'payment', label: 'حسابات الدفع' },
  { id: 'staff', label: 'الموظفين' },
  { id: 'hours', label: 'الدوام والمهلة' },
  { id: 'menu', label: 'المنيو' },
  { id: 'home', label: 'الصفحة الرئيسية' },
  { id: 'tables', label: 'الطاولات و QR' },
  { id: 'ratings', label: 'التقييمات' },
] as const
type TabId = (typeof TABS)[number]['id']

const subscribeHash = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const readHash = () => window.location.hash.slice(1)

export function AdminScreen() {
  const router = useRouter()
  const session = useStaffSession()
  useEffect(() => {
    if (session === null) router.replace(LOGIN_HREF)
  }, [session, router])

  if (!session) return <div className={s.root} aria-busy="true" />
  if (session.mode !== 'api' || session.staff.role !== 'admin') return <WrongRole session={session} />
  return <Admin key={session.token} session={session} />
}

/** A cashier or kitchen session on the settings URL goes to its own screen. */
function WrongRole({ session }: { session: StaffSession }) {
  const router = useRouter()
  useEffect(() => {
    router.replace(homeFor(session.staff.role))
  }, [router, session.staff.role])
  return <div className={s.root} aria-busy="true" />
}

/** Toast-like status line shared by the tabs. */
export type Notify = (msg: string, kind?: 'ok' | 'bad') => void

function Admin({ session }: { session: StaffSession }) {
  const router = useRouter()
  // The URL anchor (#ratings) picks the tab, also when it arrives after mount (login redirect).
  const hash = useSyncExternalStore(subscribeHash, readHash, () => '')
  const [picked, setPicked] = useState<TabId | null>(null)
  const tab: TabId = picked ?? (TABS.some((t) => t.id === hash) ? (hash as TabId) : 'payment')
  const [note, setNote] = useState<{ msg: string; kind: 'ok' | 'bad'; at: number } | null>(null)

  const onAuthError = useCallback(() => {
    void logout(session).finally(() => router.replace(LOGIN_HREF))
  }, [session, router])
  const [api] = useState<AdminApi>(() => makeAdminApi(session.token))

  const notify = useCallback<Notify>((msg, kind = 'ok') => setNote({ msg, kind, at: Date.now() }), [])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), note.kind === 'bad' ? 6000 : 3000)
    return () => clearTimeout(t)
  }, [note])

  /** Shows an API error; a lost session (PIN changed, deactivated) goes back to the PIN screen. */
  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiRequestError && e.status === 401) return onAuthError()
      notify(e instanceof Error && e.message ? e.message : 'صار خلل، جرّب كمان مرة', 'bad')
    },
    [notify, onAuthError],
  )

  const pick = (id: TabId) => {
    setPicked(id)
    try {
      history.replaceState(null, '', `#${id}`)
    } catch {
      // ignore
    }
  }

  return (
    <div className={s.root}>
      <header className={s.top}>
        <div className={s.brand}>
          <span className={s.mk} aria-hidden="true">
            ب
          </span>
          <span className={s.nm}>
            بلدنا<small>الإعدادات</small>
          </span>
        </div>
        <span className={s.sp} />
        <span className={s.who}>{session.staff.name}</span>
        <Link className={s.tbtn} href="/staff/cashier">
          <Icon name="type" />
          <span className={s.tx}>شاشة الكاشير</span>
        </Link>
        <button className={s.tbtn} onClick={onAuthError}>
          <Icon name="logout" />
          <span className={s.tx}>خروج</span>
        </button>
      </header>

      <nav
        className={s.tabs}
        role="tablist"
        aria-label="أقسام الإعدادات"
        ref={(nav) => {
          // On a phone the tab row scrolls sideways: keep the open tab in view.
          nav?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }}
      >
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={s.tab} onClick={() => pick(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className={s.main} role="tabpanel">
        {tab === 'payment' && <PaymentTab api={api} notify={notify} fail={fail} />}
        {tab === 'staff' && <StaffTab api={api} me={session.staff.id} notify={notify} fail={fail} />}
        {tab === 'hours' && <HoursTab api={api} notify={notify} fail={fail} />}
        {tab === 'menu' && <MenuTab api={api} notify={notify} fail={fail} />}
        {tab === 'home' && <HomeTab api={api} notify={notify} fail={fail} />}
        {tab === 'tables' && <TablesTab api={api} notify={notify} fail={fail} />}
        {tab === 'ratings' && <RatingsTab api={api} notify={notify} fail={fail} />}
      </main>

      <DialogHost />
      <div className={s.toastWrap} aria-live="polite">
        {note && (
          <div key={note.at} className={`${s.toast} ${note.kind === 'bad' ? s.toastBad : ''}`}>
            <Icon name={note.kind === 'bad' ? 'alert' : 'check'} />
            <span>{note.msg}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export type TabProps = { api: AdminApi; notify: Notify; fail: (e: unknown) => void }
