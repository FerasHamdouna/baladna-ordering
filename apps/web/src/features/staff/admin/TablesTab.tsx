'use client'

import type { AdminTable } from '@baladna/shared'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { isLocalOrigin, QrCode, tableUrl } from './QrCode'
import { askConfirm } from './Dialog'
import s from './admin.module.css'

const noop = () => () => {}
const useOrigin = () =>
  useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => '',
  )

export function TablesTab({ api, notify, fail }: TabProps) {
  const [list, setList] = useState<AdminTable[] | null>(null)
  const [busy, setBusy] = useState(false)
  const origin = useOrigin()

  useEffect(() => {
    api.tables().then((r) => setList(r.tables), fail)
  }, [api, fail])

  if (!list || !origin) return <p className={s.loading}>عم نحمّل…</p>

  const replace = (t: AdminTable) => setList((l) => l && l.map((x) => (x.id === t.id ? t : x)))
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
  const local = isLocalOrigin(origin)
  const active = list.filter((t) => t.isActive)

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>الطاولات و QR</h1>
        <p>كل طاولة إلها كود. الزبون بيمسحه فبيفتح المنيو والطاولة محفوظة، وطلبه بيوصل للكاشير برقم طاولته.</p>
      </header>

      {local && (
        <div className={s.banner} role="alert">
          <Icon name="alert" />
          <span>
            انت فاتح من <b dir="ltr">{new URL(origin).host}</b>: هالأكواد بتشتغل بس على واي فاي المطعم. اطبعها بعد ما
            يصير للموقع دومين حقيقي، وافتح هالصفحة من الدومين.
          </span>
        </div>
      )}

      <div className={s.actions}>
        <button
          className={`${s.btn} ${s.ok}`}
          disabled={busy}
          onClick={() =>
            run(async () => {
              const t = await api.addTable({})
              setList((l) => [...(l ?? []), t].sort((a, b) => a.number - b.number))
              notify(`انضافت طاولة ${t.number}`)
            })
          }
        >
          <Icon name="plus" />
          إضافة طاولة
        </button>
        <a
          className={s.btn}
          href="/staff/admin/tables/print"
          target="_blank"
          rel="noopener"
          aria-disabled={active.length === 0}
        >
          طباعة كل الأكواد ({active.length})
        </a>
      </div>

      <ul className={s.qrGrid}>
        {list.map((t) => (
          <li key={t.id} className={`${s.qrCard} ${t.isActive ? '' : s.cardOff}`}>
            <QrCode value={tableUrl(origin, t.qrToken)} className={s.qrImg} title={`QR طاولة ${t.number}`} />
            <div className={s.qrInfo}>
              <strong>طاولة {t.number}</strong>
              <span className={s.muted}>
                الكود{' '}
                <b dir="ltr" className={s.code}>
                  {t.code}
                </b>
              </span>
              {!t.isActive && <span className={s.flag}>موقوفة</span>}
            </div>
            <div className={s.qrBtns}>
              {t.isActive && (
                <a
                  className={`${s.btn} ${s.ghost}`}
                  href={`/staff/admin/tables/print?ids=${t.id}`}
                  target="_blank"
                  rel="noopener"
                >
                  طباعة
                </a>
              )}
              <button
                className={`${s.btn} ${s.ghost}`}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const ok = await askConfirm({
                      title: `كود جديد لطاولة ${t.number}؟`,
                      message: 'الكود المطبوع القديم رح يبطّل يشتغل، ولازم تطبع الجديد.',
                      confirmLabel: 'كود جديد',
                      danger: true,
                    })
                    if (!ok) return
                    replace(await api.updateTable(t.id, { newQr: true }))
                    notify(`طاولة ${t.number}: كود جديد. اطبعه وبدّل القديم`)
                  })
                }
              >
                كود جديد
              </button>
              <button
                className={`${s.btn} ${t.isActive ? s.bad : s.softOk}`}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    replace(await api.updateTable(t.id, { isActive: !t.isActive }))
                    notify(t.isActive ? `طاولة ${t.number} انوقفت، كودها ما بيفتح المنيو` : `طاولة ${t.number} رجعت`)
                  })
                }
              >
                {t.isActive ? 'إيقاف' : 'إرجاع'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
