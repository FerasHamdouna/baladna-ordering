import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

/**
 * Where payment receipts live. `put` returns an opaque storage key (saved in
 * `orders.payment_proof_url`), never a public URL: receipts are only reachable through a signed,
 * expiring link (see `signed-url.ts`). Swap `LocalReceiptStorage` for a Cloudinary/R2
 * implementation (private bucket + their own signed URLs) without touching the orders module.
 */
export interface ReceiptStorage {
  put(file: { data: Buffer; contentType: string; ext: string }): Promise<string>
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>
  delete(key: string): Promise<void>
}

const CONTENT_TYPE_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const KEY_RE = /^receipts\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/

/** Dev storage: files under RECEIPTS_DIR (git-ignored). Not served statically. */
export class LocalReceiptStorage implements ReceiptStorage {
  constructor(private readonly root: string) {}

  private pathOf(key: string): string | null {
    if (!KEY_RE.test(key)) return null
    const p = resolve(this.root, key.slice('receipts/'.length))
    return p.startsWith(resolve(this.root) + sep) ? p : null
  }

  async put(file: { data: Buffer; contentType: string; ext: string }) {
    const key = `receipts/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${file.ext}`
    const p = this.pathOf(key)!
    await mkdir(dirname(p), { recursive: true })
    await writeFile(p, file.data, { flag: 'wx' })
    return key
  }

  async get(key: string) {
    const p = this.pathOf(key)
    if (!p) return null
    try {
      const data = await readFile(p)
      return { data, contentType: CONTENT_TYPE_BY_EXT[key.split('.').pop()!]! }
    } catch {
      return null
    }
  }

  async delete(key: string) {
    const p = this.pathOf(key)
    if (p) await rm(p, { force: true })
  }
}
