/**
 * Shrinks a phone photo before upload (the line can be ~15 KB/s): longest side ≤ 1600 px, JPEG ~0.8.
 * A receipt screenshot stays readable at that size. Small JPEG/PNG/WebP files go up untouched; if the
 * browser can't decode the file (e.g. HEIC on some Android browsers) the original is sent and the API
 * answers with a clear Arabic error.
 */

const MAX_SIDE = 1600
const QUALITY = 0.8
const SMALL_ENOUGH = 400 * 1024
const PASS_THROUGH = new Set(['image/jpeg', 'image/png', 'image/webp'])

export type PreparedImage = { blob: Blob; name: string; originalSize: number }

async function decode(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function prepareReceiptImage(file: File): Promise<PreparedImage> {
  const original: PreparedImage = { blob: file, name: file.name || 'receipt.jpg', originalSize: file.size }
  if (file.size <= SMALL_ENOUGH && PASS_THROUGH.has(file.type)) return original

  let decoded
  try {
    decoded = await decode(file)
  } catch {
    return original
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(decoded.width, decoded.height))
    const w = Math.max(1, Math.round(decoded.width * scale))
    const h = Math.max(1, Math.round(decoded.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return original
    ctx.fillStyle = '#fff' // transparent PNG screenshots → white, not black, in JPEG
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(decoded.source, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', QUALITY))
    if (!blob || (blob.size >= file.size && PASS_THROUGH.has(file.type))) return original
    const base = (file.name || 'receipt').replace(/\.[^.]+$/, '')
    return { blob, name: `${base}.jpg`, originalSize: file.size }
  } finally {
    decoded.close?.()
  }
}

export function formatBytes(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`
}
