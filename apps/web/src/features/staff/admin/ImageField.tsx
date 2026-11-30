'use client'

import { useEffect, useRef, useState } from 'react'
import { AdminIcon } from './AdminIcons'
import s from './admin.module.css'

const VIEW = 288 // on-screen crop square, px
const OUT = 800 // saved photo, px (square)

type Crop = { img: HTMLImageElement; zoom: number; x: number; y: number }

/** Draws the photo into a square: zoom 1 = cover; x/y = offset of the photo's centre, in view px. */
function draw(ctx: CanvasRenderingContext2D, size: number, c: Crop) {
  const k = size / VIEW
  const scale = Math.max(VIEW / c.img.width, VIEW / c.img.height) * c.zoom * k
  const w = c.img.width * scale
  const h = c.img.height * scale
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(c.img, size / 2 - w / 2 + c.x * k, size / 2 - h / 2 + c.y * k, w, h)
}

/** Keeps the photo covering the whole square while dragging. */
function clamp(c: Crop): Crop {
  const scale = Math.max(VIEW / c.img.width, VIEW / c.img.height) * c.zoom
  const mx = Math.max(0, (c.img.width * scale - VIEW) / 2)
  const my = Math.max(0, (c.img.height * scale - VIEW) / 2)
  return { ...c, x: Math.max(-mx, Math.min(mx, c.x)), y: Math.max(-my, Math.min(my, c.y)) }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('not an image'))
    img.src = URL.createObjectURL(file)
  })
}

/** WebP where the browser can encode it (most), JPEG otherwise. */
function toBlob(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b && b.type === 'image/webp'
          ? resolve(b)
          : canvas.toBlob((j) => (j ? resolve(j) : reject(new Error('encode failed'))), 'image/jpeg', quality),
      'image/webp',
      quality,
    ),
  )
}

/**
 * Item photo: camera or gallery → crop square → shrink to 800 px WebP in the browser (a phone photo
 * of several MB becomes ~60 KB) → upload. `value` is the stored URL; it is saved with the item.
 */
export function ImageField({
  value,
  onChange,
  upload,
  label = 'صورة الصنف',
  removable = true,
}: {
  value: string | null
  onChange: (url: string | null) => void
  upload: (blob: Blob) => Promise<{ url: string }>
  label?: string
  /** false when a photo is required (the kitchen strip). */
  removable?: boolean
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (crop && ctx) draw(ctx, VIEW * 2, crop)
  }, [crop])

  const close = () => {
    if (crop) URL.revokeObjectURL(crop.img.src)
    setCrop(null)
  }

  const pick = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      setCrop({ img: await loadImage(file), zoom: 1, x: 0, y: 0 })
    } catch {
      setError('ما قدرنا نفتح الصورة. جرّب صورة ثانية (JPG أو PNG).')
    }
  }

  const confirm = async () => {
    if (!crop) return
    setBusy(true)
    setError('')
    try {
      const out = document.createElement('canvas')
      out.width = out.height = OUT
      draw(out.getContext('2d')!, OUT, crop)
      onChange((await upload(await toBlob(out))).url)
      close()
    } catch {
      setError('ما انرفعت الصورة. تأكد من النت وجرّب مرة ثانية.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={s.field}>
      <span className={s.flabel}>{label}</span>
      <div className={s.photoField}>
        <div className={`${s.thumb} ${s.big}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded menu photo (API or cloud URL) */}
          {value ? <img src={value} alt="" /> : <AdminIcon name="photo" />}
        </div>
        <div className={s.actions}>
          <button type="button" className={s.btn} onClick={() => fileRef.current?.click()}>
            {value ? 'غيّر الصورة' : 'صوّر أو اختار صورة'}
          </button>
          {value && removable && (
            <button type="button" className={`${s.btn} ${s.bad}`} onClick={() => onChange(null)}>
              شيل الصورة
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {error && !crop && <span className={s.ferr}>{error}</span>}

      {crop && (
        <div className={s.overlay} role="dialog" aria-modal="true" aria-labelledby="crop-title">
          <div className={s.cropBox}>
            <h2 id="crop-title" className={s.subHead}>
              قصّ الصورة
            </h2>
            <p className={s.fhint}>اسحب الصورة لتحرّكها، وكبّرها من الشريط.</p>
            <canvas
              ref={canvasRef}
              width={VIEW * 2}
              height={VIEW * 2}
              style={{ width: VIEW, height: VIEW }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y }
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (d) setCrop(clamp({ ...crop, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }))
              }}
              onPointerUp={() => {
                drag.current = null
              }}
            />
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={crop.zoom}
              aria-label="تكبير"
              onChange={(e) => setCrop(clamp({ ...crop, zoom: Number(e.target.value) }))}
            />
            {error && <span className={s.ferr}>{error}</span>}
            <div className={s.actions}>
              <button type="button" className={`${s.btn} ${s.ok}`} disabled={busy} onClick={confirm}>
                {busy ? 'عم نرفع…' : 'استخدم الصورة'}
              </button>
              <button type="button" className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={close}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
