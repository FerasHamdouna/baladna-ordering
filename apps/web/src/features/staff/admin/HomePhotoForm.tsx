'use client'

import type { HomePhoto } from '@baladna/shared'
import { useState } from 'react'
import { Icon } from '../cashier/Icon'
import type { TabProps } from './AdminScreen'
import { askConfirm } from './Dialog'
import { ImageField } from './ImageField'
import s from './admin.module.css'

type Props = TabProps & {
  /** null = new photo. */
  photo: HomePhoto | null
  /** Strip size before this change, for the «under 4 photos» warning. */
  count: number
  onSaved: (photo: HomePhoto) => void
  onDeleted: (id: string) => void
  onClose: () => void
}

/** Add, replace or remove one «من مطبخنا» photo. */
export function HomePhotoForm({ api, notify, fail, photo, count, onSaved, onDeleted, onClose }: Props) {
  const [image, setImage] = useState<string | null>(photo?.imageUrl ?? null)
  const [alt, setAlt] = useState(photo?.alt ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (!image) return setErr('اختار صورة')
    setErr('')
    setBusy(true)
    try {
      const saved = photo
        ? await api.updatePhoto(photo.id, { alt: alt.trim(), ...(image !== photo.imageUrl ? { imageUrl: image } : {}) })
        : await api.addPhoto({ imageUrl: image, alt: alt.trim() })
      notify(photo ? 'انحفظت الصورة' : 'انضافت الصورة لآخر الشريط')
      onSaved(saved)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!photo) return
    const ok = await askConfirm({
      title: 'تشيل هالصورة من الشريط؟',
      message: count - 1 < 4 ? 'بيضل أقل من 4 صور، فقسم «من مطبخنا» بيختفي لحد ما تضيف صور.' : 'بتنحذف وما في رجعة.',
      confirmLabel: 'شيلها',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await api.deletePhoto(photo.id)
      notify('انشالت الصورة')
      onDeleted(photo.id)
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }

  // Starting photos live in the web app (/images/...): they can be replaced, the new one is an upload.
  return (
    <div className={s.cards}>
      <button type="button" className={`${s.btn} ${s.ghost} ${s.back}`} onClick={onClose}>
        <Icon name="chevR" /> رجوع
      </button>
      <div className={s.card}>
        <h2 className={s.cardHead}>{photo ? 'صورة من المطبخ' : 'صورة جديدة'}</h2>
        <ImageField label="الصورة" value={image} onChange={setImage} upload={api.uploadImage} removable={false} />
        <label className={s.field}>
          <span className={s.flabel}>شو بالصورة؟ (اختياري)</span>
          <input
            value={alt}
            maxLength={60}
            placeholder="مثلاً: سيخ الشاورما"
            onChange={(e) => setAlt(e.target.value)}
          />
          <span className={s.fhint}>ما بيبين عالصورة، بس بيساعد اللي بيقرأوا الشاشة بالصوت وجوجل.</span>
        </label>
      </div>

      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      <div className={s.actions}>
        <button type="button" className={`${s.btn} ${s.ok} ${s.big}`} disabled={busy} onClick={save}>
          {busy ? 'عم نحفظ…' : photo ? 'حفظ' : 'أضف الصورة'}
        </button>
        <button type="button" className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={onClose}>
          إلغاء
        </button>
        {photo && (
          <button type="button" className={`${s.btn} ${s.bad}`} disabled={busy} onClick={remove}>
            شيل الصورة
          </button>
        )}
      </div>
    </div>
  )
}
