'use client'

import { type AdminCategory, type AdminMenuItem, MenuItemInput, Price, SINGLE_VARIANT_LABEL } from '@baladna/shared'
import { useState } from 'react'
import { CATEGORY_META } from '@/features/menu/menu.data'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { ImageField } from './ImageField'
import { type AddonLine, AddonsEditor, newKey, type SizeLine, SizesEditor } from './ItemLines'
import { Switch } from './PaymentTab'
import { askConfirm } from './Dialog'
import s from './admin.module.css'

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

type Props = TabProps & {
  /** null = new item in `categoryId`. */
  item: AdminMenuItem | null
  categoryId: string
  categories: AdminCategory[]
  onSaved: (item: AdminMenuItem, prevCategoryId: string) => void
  onDeleted: (id: string) => void
  onClose: () => void
}

function initialSizes(item: AdminMenuItem | null): { single: boolean; lines: SizeLine[] } {
  const v = item?.variants ?? []
  if (v.length === 0) return { single: true, lines: [{ key: newKey(), label: SINGLE_VARIANT_LABEL, price: '' }] }
  return {
    single: v.length === 1 && v[0]!.label === SINGLE_VARIANT_LABEL,
    lines: v.map((x) => ({ key: x.id, id: x.id, label: x.label, price: fmt(x.price) })),
  }
}

/** Parses a typed price; null when empty or not a valid ILS amount. */
function price(text: string): number | null {
  const t = text.trim().replace('٫', '.')
  if (!t) return null
  const p = Price.safeParse(Number(t))
  return p.success ? p.data : null
}

/** Add or edit one item: name, description, photo, one price or sizes, add-ons, «الأكثر طلباً». */
export function ItemForm({ api, notify, fail, item, categoryId, categories, onSaved, onDeleted, onClose }: Props) {
  const init = initialSizes(item)
  const [catId, setCatId] = useState(item?.categoryId ?? categoryId)
  const [name, setName] = useState(item?.nameAr ?? '')
  const [desc, setDesc] = useState(item?.description ?? '')
  const [image, setImage] = useState<string | null>(item?.imageUrl ?? null)
  const [featured, setFeatured] = useState(item?.isFeatured ?? false)
  const [hidden, setHidden] = useState(item?.isHidden ?? false)
  const [single, setSingle] = useState(init.single)
  const [sizes, setSizes] = useState<SizeLine[]>(init.lines)
  const [addons, setAddons] = useState<AddonLine[]>(
    (item?.addons ?? []).map((a) => ({
      key: a.id,
      id: a.id,
      name: a.name,
      price: fmt(a.price),
      isAvailable: a.isAvailable,
    })),
  )
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  // Some built-in categories style particular items by their Arabic name (features/menu/*.data.ts).
  const styled = item && item.nameAr !== name.trim() && CATEGORY_META[item.categoryId]

  const switchMode = (toSingle: boolean) => {
    if (toSingle === single) return
    setSingle(toSingle)
    const first = sizes[0]
    setSizes(
      toSingle
        ? [{ key: first?.key ?? newKey(), id: first?.id, label: SINGLE_VARIANT_LABEL, price: first?.price ?? '' }]
        : [{ ...(first ?? { key: newKey(), price: '' }), label: '' }],
    )
  }

  const build = (): MenuItemInput | string => {
    const variants = []
    for (const l of single ? sizes.slice(0, 1) : sizes) {
      const p = price(l.price)
      if (p === null) return single ? 'حط سعر الصنف' : `حط سعر «${l.label || 'الحجم'}»`
      variants.push({ ...(l.id ? { id: l.id } : {}), label: single ? SINGLE_VARIANT_LABEL : l.label, price: p })
    }
    const extra = []
    for (const a of addons) {
      const p = price(a.price)
      if (p === null) return `حط سعر الإضافة «${a.name || '…'}»`
      extra.push({ ...(a.id ? { id: a.id } : {}), name: a.name, price: p, isAvailable: a.isAvailable })
    }
    const body = {
      categoryId: catId,
      nameAr: name,
      description: desc.trim() || null,
      imageUrl: image,
      isFeatured: featured,
      variants,
      addons: extra,
    }
    const parsed = MenuItemInput.safeParse(body)
    return parsed.success ? body : (parsed.error.issues[0]?.message ?? 'في شي ناقص')
  }

  const save = async () => {
    const body = build()
    if (typeof body === 'string') return setErr(body)
    setErr('')
    setBusy(true)
    try {
      let saved = item ? await api.saveItem(item.id, body) : await api.addItem({ ...body, categoryId: catId })
      if (saved.isHidden !== hidden) saved = await api.updateItem(saved.id, { isHidden: hidden })
      notify(item ? `انحفظ ${saved.nameAr}` : `انضاف ${saved.nameAr} للمنيو`)
      onSaved(saved, item?.categoryId ?? catId)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!item) return
    const ok = await askConfirm({
      title: `تحذف «${item.nameAr}»؟`,
      message: 'بيختفي من المنيو وما في رجعة. الطلبات القديمة بتضل محفوظة.',
      confirmLabel: 'احذف',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await api.deleteItem(item.id)
      notify(res.archived ? `انحذف ${item.nameAr} (الطلبات القديمة محفوظة)` : `انحذف ${item.nameAr}`)
      onDeleted(item.id)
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
        <h2 className={s.cardHead}>{item ? `تعديل ${item.nameAr}` : 'صنف جديد'}</h2>

        {item?.priceReview && (
          <div className={s.review}>
            <span>
              المطبوع: <b className={s.num}>{item.priceReview.printed}</b> · الموقع القديم:{' '}
              <b className={s.num}>{item.priceReview.oldSite}</b>. لما تحفظ، بنعتبر الأسعار مأكدة.
            </span>
          </div>
        )}

        <label className={s.field}>
          <span className={s.flabel}>اسم الصنف</span>
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          {styled && (
            <span className={s.fhint}>
              هالقسم إله شكل خاص بالمنيو، وبعض أصنافه مرسومة حسب اسمها. لو غيّرت الاسم ممكن يرجع الصنف للشكل العادي.
            </span>
          )}
        </label>

        <label className={s.field}>
          <span className={s.flabel}>الوصف (اختياري)</span>
          <textarea rows={2} maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </label>

        <label className={s.field}>
          <span className={s.flabel}>القسم</span>
          <select className={s.select} value={catId} onChange={(e) => setCatId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameAr}
              </option>
            ))}
          </select>
        </label>

        <ImageField value={image} onChange={setImage} upload={api.uploadImage} />
      </div>

      <div className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.subHead}>السعر</h2>
          <div className={s.seg} role="group" aria-label="نوع السعر">
            <button type="button" aria-pressed={single} onClick={() => switchMode(true)}>
              سعر واحد
            </button>
            <button type="button" aria-pressed={!single} onClick={() => switchMode(false)}>
              أحجام
            </button>
          </div>
        </div>
        {single ? (
          <label className={s.priceField}>
            <span>السعر</span>
            <span className={s.withUnit}>
              <input
                dir="ltr"
                inputMode="decimal"
                value={sizes[0]?.price ?? ''}
                onChange={(e) => setSizes([{ ...sizes[0]!, price: e.target.value }])}
              />
              <span>₪</span>
            </span>
          </label>
        ) : (
          <SizesEditor lines={sizes} onChange={setSizes} />
        )}
      </div>

      <div className={s.card}>
        <h2 className={s.subHead}>الإضافات</h2>
        <AddonsEditor lines={addons} onChange={setAddons} />
      </div>

      <div className={s.card}>
        <Switch on={featured} label="«الأكثر طلباً»" onChange={setFeatured} />
        <Switch on={!hidden} label={hidden ? 'مخفي من المنيو' : 'ظاهر بالمنيو'} onChange={(on) => setHidden(!on)} />
      </div>

      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      <div className={s.actions}>
        <button type="button" className={`${s.btn} ${s.ok} ${s.big}`} disabled={busy} onClick={save}>
          {busy ? 'عم نحفظ…' : item ? 'حفظ' : 'أضف الصنف'}
        </button>
        <button type="button" className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={onClose}>
          إلغاء
        </button>
        {item && (
          <button type="button" className={`${s.btn} ${s.bad}`} disabled={busy} onClick={remove}>
            حذف الصنف
          </button>
        )}
      </div>
    </div>
  )
}
