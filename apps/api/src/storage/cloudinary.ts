import { createHash, randomUUID } from 'node:crypto'
import type { MediaStorage } from './media-storage'
import type { ReceiptStorage } from './receipt-storage'

/**
 * Cloudinary storage over its plain REST API (no SDK). Configured from one env var,
 * `CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>` (copy it from the
 * Cloudinary dashboard). Menu/home photos are public uploads; receipts are `authenticated`
 * assets that only the API can fetch, then serve behind its own signed, expiring link.
 */
export interface CloudinaryCreds {
  cloudName: string
  apiKey: string
  apiSecret: string
}

export function parseCloudinaryUrl(url: string): CloudinaryCreds {
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/.exec(url.trim())
  if (!m) throw new Error('CLOUDINARY_URL must look like cloudinary://<api_key>:<api_secret>@<cloud_name>')
  return { apiKey: decodeURIComponent(m[1]!), apiSecret: decodeURIComponent(m[2]!), cloudName: m[3]! }
}

/** Cloudinary's request signature: sha1 of the sorted `k=v` pairs joined by `&`, plus the secret. */
export function signParams(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return createHash('sha1')
    .update(toSign + apiSecret)
    .digest('hex')
}

const FOLDER = 'baladna'
const EXT_RE = /^(jpg|png|webp)$/
const CONTENT_TYPE_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

class CloudinaryClient {
  constructor(private readonly c: CloudinaryCreds) {}

  private api(path: string) {
    return `https://api.cloudinary.com/v1_1/${this.c.cloudName}/image/${path}`
  }

  private signed(params: Record<string, string>) {
    const p = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) }
    return { ...p, api_key: this.c.apiKey, signature: signParams(p, this.c.apiSecret) }
  }

  async upload(
    file: { data: Buffer; contentType: string },
    publicId: string,
    type: 'upload' | 'authenticated',
  ): Promise<{ secure_url: string }> {
    const form = new FormData()
    for (const [k, v] of Object.entries(this.signed({ public_id: publicId, type, overwrite: 'false' }))) {
      form.append(k, v)
    }
    form.append('file', new Blob([new Uint8Array(file.data)], { type: file.contentType }), 'upload')
    const res = await fetch(this.api('upload'), { method: 'POST', body: form })
    if (!res.ok) throw new Error(`Cloudinary upload failed (${res.status}): ${await res.text()}`)
    return (await res.json()) as { secure_url: string }
  }

  async destroy(publicId: string, type: 'upload' | 'authenticated') {
    const body = new URLSearchParams(this.signed({ public_id: publicId, type, invalidate: 'true' }))
    const res = await fetch(this.api('destroy'), { method: 'POST', body })
    if (!res.ok) throw new Error(`Cloudinary delete failed (${res.status}): ${await res.text()}`)
  }

  /** Bytes of a private asset, through Cloudinary's signed download endpoint. */
  async download(publicId: string, format: string, type: 'authenticated'): Promise<Buffer | null> {
    const qs = new URLSearchParams(this.signed({ public_id: publicId, format, type }))
    const res = await fetch(`${this.api('download')}?${qs}`)
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`Cloudinary download failed (${res.status})`)
    return Buffer.from(await res.arrayBuffer())
  }

  /** The public id inside one of our public delivery URLs, or null for any other URL. */
  publicIdOf(url: string): string | null {
    const prefix = `https://res.cloudinary.com/${this.c.cloudName}/image/upload/`
    if (!url.startsWith(prefix)) return null
    const m = new RegExp(`^(?:v\\d+/)?(${FOLDER}/media/[0-9a-f-]{36})\\.(jpg|png|webp)$`).exec(url.slice(prefix.length))
    return m ? m[1]! : null
  }
}

/** Public photos (menu items, offers, home strip). `put` returns the absolute https URL. */
export class CloudinaryMediaStorage implements MediaStorage {
  private readonly client: CloudinaryClient
  constructor(creds: CloudinaryCreds) {
    this.client = new CloudinaryClient(creds)
  }

  async put(file: { data: Buffer; contentType: string; ext: string }) {
    if (!EXT_RE.test(file.ext)) throw new Error(`unsupported image type: ${file.ext}`)
    const res = await this.client.upload(file, `${FOLDER}/media/${randomUUID()}`, 'upload')
    return res.secure_url
  }

  /** Cloud photos are served by Cloudinary's CDN, never through the API's `/media` route. */
  async get() {
    return null
  }

  async delete(url: string) {
    const id = this.client.publicIdOf(url)
    if (id) await this.client.destroy(id, 'upload')
  }
}

/**
 * Payment receipts. Keys keep the local format (`receipts/<date>/<uuid>.<ext>`) so stored
 * `orders.payment_proof_url` values and the signed `/receipts/*` links stay the same.
 */
export class CloudinaryReceiptStorage implements ReceiptStorage {
  private readonly client: CloudinaryClient
  constructor(creds: CloudinaryCreds) {
    this.client = new CloudinaryClient(creds)
  }

  private parse(key: string) {
    const m = /^(receipts\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36})\.(jpg|png|webp)$/.exec(key)
    return m ? { publicId: `${FOLDER}/${m[1]}`, ext: m[2]! } : null
  }

  async put(file: { data: Buffer; contentType: string; ext: string }) {
    const key = `receipts/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${file.ext}`
    const p = this.parse(key)
    if (!p) throw new Error(`unsupported image type: ${file.ext}`)
    await this.client.upload(file, p.publicId, 'authenticated')
    return key
  }

  async get(key: string) {
    const p = this.parse(key)
    if (!p) return null
    const data = await this.client.download(p.publicId, p.ext, 'authenticated')
    return data ? { data, contentType: CONTENT_TYPE_BY_EXT[p.ext]! } : null
  }

  async delete(key: string) {
    const p = this.parse(key)
    if (p) await this.client.destroy(p.publicId, 'authenticated')
  }
}
