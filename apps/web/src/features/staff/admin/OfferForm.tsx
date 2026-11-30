'use client'

import { type AdminCategory, type AdminOffer, OfferInput, Price } from '@baladna/shared'
import { useEffect, useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { askConfirm } from './Dialog'
import { ImageField } from './ImageField'
import { Switch } from './PaymentTab'
import s from './admin.module.css'

const fmt = (n: number | null) => (n === null ? '' : Number.isInteger(n) ? String(n) : n.toFixed(2))
const TAGS = ['عرض اليوم', 'للعيلة', 'عرض الأسبوع', 'كل خميس']

/** ISO → the phone's local «YYYY-MM-DDTHH:mm» for <input type="datetime-local">. */
function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
/** Tonight 23:59 on the phone's clock. */
function endOfToday(): string {
  const d = new Date()
  d.setHours(23, 59, 0, 0)
  return toLocalInput(d.toISOString())
}

/** Parses a typed price; null when empty, NaN when not a valid ILS amount. */
function price(text: string): number | null {
  const t = text.trim().replace('٫', '.')
  if (!t) return null
  const p = Price.safeParse(Number(t))
  return p.success ? p.data : NaN
}

type Props = TabProps & {
  /** null = new offer. */
  offer: AdminOffer | null
  onSaved: (offer: AdminOffer) => void
  onDeleted: (id: string) => void
  onClose: () => void
}

/** Add or edit one home-page offer. */
export function OfferForm({ api, notify, fail, offer, onSaved, onDeleted, onClose }: Props) {
  const [tag, setTag] = useState(offer?.tag ?? TAGS[0]!)
  const [title, setTitle] = useState(offer?.title ?? '')
  const [desc, setDesc] = useState(offer?.description ?? '')
  const [now, setNow] = useState(fmt(offer?.price ?? null))
  const [was, setWas] = useState(fmt(offer?.oldPrice ?? null))
  const [ends, setEnds] = useState(toLocalInput(offer?.endsAt ?? null))
  const [timed, setTimed] = useState(Boolean(offer?.endsAt))
  // A link to a deleted/hidden item already opens the whole menu: show it that way.
  const [itemId, setItemId] = useState((offer?.itemName && offer.itemId) || '')
  const [image, setImage] = useState<string | null>(offer?.imageUrl ?? null)
  const [active, setActive] = useState(offer?.isActive ?? true)
  const [cats, setCats] = useState<AdminCategory[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.menu().then((m) => setCats(m.categories), fail)
  }, [api, fail])

  const build = (): OfferInput | string => {
    const p = price(now)
    if (p === null || Number.isNaN(p)) return 'حط سعر العرض'
    const old = price(was)
    if (Number.isNaN(old)) return 'السعر القديم مش مزبوط'
    let endsAt: string | null = null
    if (timed) {
      const d = new Date(ends)
      if (!ends || Number.isNaN(d.getTime())) return 'اختار لإيمتى العرض'
      if (d.getTime() <= Date.now()) return 'وقت الانتهاء لازم يكون بعدين، مش فات'
      endsAt = d.toISOString()
    }
    const body = {
      tag,
      title,
      description: desc.trim() || null,
      price: p,
      oldPrice: old,
      endsAt,
      itemId: itemId || null,
      imageUrl: image,
      isActive: active,
    }
    const parsed = OfferInput.safeParse(body)
    return parsed.success ? parsed.data : (parsed.error.issues[0]?.message ?? 'في شي ناقص')
  }

  const save = async () => {
    const body = build()
    if (typeof body === 'string') return setErr(body)
    setErr('')
    setBusy(true)
    try {
      const saved = offer ? await api.updateOffer(offer.id, body) : await api.addOffer(body)
      notify(offer ? `انحفظ عرض «${saved.title}»` : `انضاف عرض «${saved.title}» للصفحة الرئيسية`)
      onSaved(saved)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!offer) return
    const ok = await askConfirm({
      title: `تحذف عرض «${offer.title}»؟`,
      message: 'بيختفي من الصفحة الرئيسية وما في رجعة. لو بدك توقفه بس، اخفيه.',
      confirmLabel: 'احذف',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await api.deleteOffer(offer.id)
      notify(`انحذف عرض «${offer.title}»`)
      onDeleted(offer.id)
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }

  return (
    <div className={s.cards}>
      <button type="button" className={`${s.btn} ${s.ghost} ${s.back}`} onClick={onClose}>
        <Icon name="chevR" /> رجوع
      </button>
      <div className={s.card}>
        <h2 className={s.cardHead}>{offer ? `تعديل «${offer.title}»` : 'عرض جديد'}</h2>

        <label className={s.field}>
          <span className={s.flabel}>الكلمة فوق العرض</span>
          <input value={tag} maxLength={20} onChange={(e) => setTag(e.target.value)} />
        </label>
        <div className={`${s.seg} flex-wrap`} role="group" aria-label="كلمات جاهزة">
          {TAGS.map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(t)}>
              {t}
            </button>
          ))}
        </div>

        <label className={s.field}>
          <span className={s.flabel}>اسم العرض</span>
          <input
            value={title}
            maxLength={50}
            placeholder="مثلاً: وجبة شاورما لشخص"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label className={s.field}>
          <span className={s.flabel}>شو فيه (اختياري)</span>
          <textarea
            rows={2}
            maxLength={120}
            placeholder="ساندويش + بطاطا + مشروب"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
        </label>

        <div className={s.row2}>
          <label className={s.priceField}>
            <span>سعر العرض</span>
            <span className={s.withUnit}>
              <input dir="ltr" inputMode="decimal" value={now} onChange={(e) => setNow(e.target.value)} />
              <span>₪</span>
            </span>
          </label>
          <label className={s.priceField}>
            <span>السعر قبل (اختياري)</span>
            <span className={s.withUnit}>
              <input dir="ltr" inputMode="decimal" value={was} onChange={(e) => setWas(e.target.value)} />
              <span>₪</span>
            </span>
          </label>
        </div>
      </div>

      <div className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.subHead}>لإيمتى؟</h2>
          <div className={s.seg} role="group" aria-label="مدة العرض">
            <button type="button" aria-pressed={!timed} onClick={() => setTimed(false)}>
              بدون وقت
            </button>
            <button
              type="button"
              aria-pressed={timed}
              onClick={() => {
                setTimed(true)
                if (!ends) setEnds(endOfToday())
              }}
            >
              لحد وقت معيّن
            </button>
          </div>
        </div>
        {timed ? (
          <label className={s.field}>
            <span className={s.flabel}>بينتهي</span>
            <input type="datetime-local" dir="ltr" value={ends} onChange={(e) => setEnds(e.target.value)} />
            <span className={s.fhint}>بيطلع عداد تنازلي، ولما يخلص الوقت بيختفي العرض لحاله.</span>
          </label>
        ) : (
          <p className={s.fhint}>العرض بيضل ظاهر لحد ما تخفيه أو تحذفه.</p>
        )}
      </div>

      <div className={s.card}>
        <label className={s.field}>
          <span className={s.flabel}>زر «اطلب العرض» بيفتح</span>
          <select className={s.select} value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">المنيو كله</option>
            {offer?.itemId && !cats && <option value={offer.itemId}>{offer.itemName ?? '…'}</option>}
            {cats?.map((c) => (
              <optgroup key={c.id} label={c.nameAr}>
                {c.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nameAr}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {offer?.itemId && !offer.itemName && (
            <span className={s.fhint}>الصنف اللي كان مربوط انحذف أو انخفى، فالزر بيفتح المنيو كله.</span>
          )}
        </label>
        <ImageField label="صورة العرض (اختياري)" value={image} onChange={setImage} upload={api.uploadImage} />
        <Switch on={active} label={active ? 'ظاهر بالصفحة الرئيسية' : 'مخفي'} onChange={setActive} />
      </div>

      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      <div className={s.actions}>
        <button type="button" className={`${s.btn} ${s.ok} ${s.big}`} disabled={busy} onClick={save}>
          {busy ? 'عم نحفظ…' : offer ? 'حفظ' : 'أضف العرض'}
        </button>
        <button type="button" className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={onClose}>
          إلغاء
        </button>
        {offer && (
          <button type="button" className={`${s.btn} ${s.bad}`} disabled={busy} onClick={remove}>
            حذف العرض
          </button>
        )}
      </div>
    </div>
  )
}
