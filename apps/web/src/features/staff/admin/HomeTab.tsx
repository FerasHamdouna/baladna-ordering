'use client'

import { type AdminHome, type AdminOffer, HOME_PHOTOS_MIN, type HomePhoto, type HomeSections } from '@baladna/shared'
import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { AdminIcon } from './AdminIcons'
import { HomePhotoForm } from './HomePhotoForm'
import { MoveButtons, type Run } from './MenuLists'
import { OfferForm } from './OfferForm'
import { Switch } from './PaymentTab'
import s from './admin.module.css'

type View = { at: 'list' } | { at: 'offer'; id: string | null } | { at: 'photo'; id: string | null }

const SECTIONS: { key: keyof HomeSections; label: string }[] = [
  { key: 'photos', label: '«من مطبخنا» (شريط الصور)' },
  { key: 'offers', label: 'العروض' },
  { key: 'payment', label: 'ملاحظة الدفع' },
  { key: 'visit', label: '«زورونا» (العنوان والخريطة)' },
]

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
const endsLabel = (iso: string) =>
  new Date(iso).toLocaleString('ar-u-nu-latn', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

/**
 * The landing page: which sections show, the offers and the kitchen photo strip. Every change goes
 * straight to the API and `GET /home` is never cached, so the home page shows it on the next load.
 */
export function HomeTab(props: TabProps) {
  const { api, notify, fail } = props
  const [home, setHome] = useState<AdminHome | null>(null)
  const [view, setView] = useState<View>({ at: 'list' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.home().then(setHome, fail)
  }, [api, fail])

  const go = (v: View) => {
    setView(v)
    window.scrollTo({ top: 0 })
  }

  const run: Run = useCallback(
    async (job) => {
      if (busy) return false
      setBusy(true)
      try {
        await job()
        return true
      } catch (e) {
        fail(e)
        return false
      } finally {
        setBusy(false)
      }
    },
    [busy, fail],
  )

  const putOffer = (o: AdminOffer) =>
    setHome(
      (h) =>
        h && {
          ...h,
          offers: h.offers.some((x) => x.id === o.id) ? h.offers.map((x) => (x.id === o.id ? o : x)) : [...h.offers, o],
        },
    )
  const putPhoto = (p: HomePhoto) =>
    setHome(
      (h) =>
        h && {
          ...h,
          photos: h.photos.some((x) => x.id === p.id) ? h.photos.map((x) => (x.id === p.id ? p : x)) : [...h.photos, p],
        },
    )

  if (!home) return <p className={s.loading}>عم نحمّل…</p>

  if (view.at === 'offer') {
    return (
      <section className={s.section}>
        <OfferForm
          key={view.id ?? 'new'}
          {...props}
          offer={home.offers.find((o) => o.id === view.id) ?? null}
          onSaved={(o) => {
            putOffer(o)
            go({ at: 'list' })
          }}
          onDeleted={(id) => {
            setHome((h) => h && { ...h, offers: h.offers.filter((o) => o.id !== id) })
            go({ at: 'list' })
          }}
          onClose={() => go({ at: 'list' })}
        />
      </section>
    )
  }

  if (view.at === 'photo') {
    return (
      <section className={s.section}>
        <HomePhotoForm
          key={view.id ?? 'new'}
          {...props}
          photo={home.photos.find((p) => p.id === view.id) ?? null}
          count={home.photos.length}
          onSaved={(p) => {
            putPhoto(p)
            go({ at: 'list' })
          }}
          onDeleted={(id) => {
            setHome((h) => h && { ...h, photos: h.photos.filter((p) => p.id !== id) })
            go({ at: 'list' })
          }}
          onClose={() => go({ at: 'list' })}
        />
      </section>
    )
  }

  const toggleSection = (key: keyof HomeSections, on: boolean) =>
    void run(async () => {
      const sections = await api.saveSections({ [key]: on })
      setHome((h) => h && { ...h, sections })
      notify(on ? 'القسم رجع ظاهر بالصفحة الرئيسية' : 'القسم انخفى من الصفحة الرئيسية')
    })

  const shownOffers = home.offers.filter((o) => o.isActive && !o.expired).length

  return (
    <section className={s.section}>
      <header className={s.secHead}>
        <h1>الصفحة الرئيسية</h1>
        <p>اللي بتغيّره هون بيبين للزباين أول ما يفتحوا الموقع. الصورة الكبيرة فوق (الواجهة) دايماً ظاهرة.</p>
      </header>

      <div className={s.card}>
        <h2 className={s.subHead}>الأقسام</h2>
        {SECTIONS.map(({ key, label }) => (
          <Switch
            key={key}
            on={home.sections[key]}
            label={label}
            disabled={busy}
            onChange={(on) => toggleSection(key, on)}
          />
        ))}
      </div>

      <h2 className={s.subHead}>العروض</h2>
      {home.sections.offers && home.offers.length > 0 && shownOffers === 0 && (
        <p className={s.fhint}>ما في ولا عرض ظاهر هلّق، فقسم العروض مخفي عن الزباين.</p>
      )}
      {home.offers.length === 0 && <p className={s.muted}>ما في عروض لسا.</p>}
      <ul className={s.list}>
        {home.offers.map((o, k) => (
          <li key={o.id} className={`${s.catRow} ${!o.isActive || o.expired ? s.cardOff : ''}`}>
            <MoveButtons
              first={k === 0}
              last={k === home.offers.length - 1}
              onMove={(d) => void run(async () => setHome(await api.moveOffer(o.id, d)))}
            />
            <button type="button" className={s.catOpen} onClick={() => go({ at: 'offer', id: o.id })}>
              <span className={s.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded offer photo */}
                {o.imageUrl ? <img src={o.imageUrl} alt="" loading="lazy" /> : <AdminIcon name="photo" />}
              </span>
              <span className="grid min-w-0 gap-0.5">
                <strong>{o.title}</strong>
                <span className={`${s.muted} ${s.num}`}>
                  {o.tag} · {fmt(o.price)} ₪{o.oldPrice !== null ? ` بدل ${fmt(o.oldPrice)}` : ''}
                </span>
                <span className="flex flex-wrap gap-1">
                  {!o.isActive && <span className={s.flag}>مخفي</span>}
                  {o.expired && <span className={`${s.flag} ${s.warn}`}>خلص وقته</span>}
                  {o.endsAt && !o.expired && <span className={`${s.flag} ${s.info}`}>لحد {endsLabel(o.endsAt)}</span>}
                </span>
              </span>
            </button>
            <Switch
              on={o.isActive}
              label={o.isActive ? 'ظاهر' : 'مخفي'}
              onChange={(on) =>
                void run(async () => {
                  putOffer(await api.updateOffer(o.id, { isActive: on }))
                  notify(on ? `عرض «${o.title}» رجع ظاهر` : `عرض «${o.title}» انخفى`)
                })
              }
            />
          </li>
        ))}
      </ul>
      <button type="button" className={`${s.btn} ${s.ok} ${s.big}`} onClick={() => go({ at: 'offer', id: null })}>
        + عرض جديد
      </button>

      <h2 className={s.subHead}>صور «من مطبخنا»</h2>
      {home.photos.length < HOME_PHOTOS_MIN && (
        <div className={s.banner} role="status">
          <Icon name="alert" />
          <span>
            الشريط بيبين لما يصير فيه {HOME_PHOTOS_MIN} صور على الأقل (هلّق {home.photos.length}).
          </span>
        </div>
      )}
      <ul className={s.list}>
        {home.photos.map((p, k) => (
          <li key={p.id} className={s.catRow}>
            <MoveButtons
              first={k === 0}
              last={k === home.photos.length - 1}
              onMove={(d) => void run(async () => setHome(await api.movePhoto(p.id, d)))}
            />
            <button type="button" className={s.catOpen} onClick={() => go({ at: 'photo', id: p.id })}>
              <span className={s.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- strip photo (upload or /images) */}
                <img src={p.imageUrl} alt="" loading="lazy" />
              </span>
              <span className="grid min-w-0 gap-0.5">
                <strong>{p.alt || 'بدون وصف'}</strong>
                {p.imageUrl.startsWith('/images/sample/') && (
                  <span className={`${s.flag} ${s.warn} justify-self-start`}>صورة مؤقتة، بدّلها</span>
                )}
              </span>
              <Icon name="chevL" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={`${s.btn} ${s.ok} ${s.big}`} onClick={() => go({ at: 'photo', id: null })}>
        + صورة جديدة
      </button>
    </section>
  )
}
