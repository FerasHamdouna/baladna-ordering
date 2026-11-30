import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

/**
 * Public menu photos. Unlike receipts these are meant to be seen by everyone, so `put` returns
 * the URL stored in `items.image_url`. Locally that is a `/media/menu/<uuid>.<ext>` path served
 * by the API (and proxied by the web app on its own origin). At deploy, swap `LocalMediaStorage`
 * for a Cloudinary/R2 implementation that returns its absolute public URL.
 */
export interface MediaStorage {
  put(file: { data: Buffer; contentType: string; ext: string }): Promise<string>
  /** Only for `/media/...` URLs this storage wrote; null otherwise. */
  get(url: string): Promise<{ data: Buffer; contentType: string } | null>
  /** Ignores URLs this storage does not own. */
  delete(url: string): Promise<void>
}

const CONTENT_TYPE_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const URL_RE = /^\/media\/menu\/([0-9a-f-]{36}\.(jpg|png|webp))$/

/** Dev storage: files under MEDIA_DIR/menu (git-ignored), served by `GET /media/menu/:file`. */
export class LocalMediaStorage implements MediaStorage {
  constructor(private readonly root: string) {}

  private pathOf(url: string): string | null {
    const m = URL_RE.exec(url)
    if (!m) return null
    const p = resolve(this.root, 'menu', m[1]!)
    return p.startsWith(resolve(this.root) + sep) ? p : null
  }

  async put(file: { data: Buffer; contentType: string; ext: string }) {
    const url = `/media/menu/${randomUUID()}.${file.ext}`
    await mkdir(resolve(this.root, 'menu'), { recursive: true })
    await writeFile(this.pathOf(url)!, file.data, { flag: 'wx' })
    return url
  }

  async get(url: string) {
    const p = this.pathOf(url)
    if (!p) return null
    try {
      return { data: await readFile(p), contentType: CONTENT_TYPE_BY_EXT[url.split('.').pop()!]! }
    } catch {
      return null
    }
  }

  async delete(url: string) {
    const p = this.pathOf(url)
    if (p) await rm(p, { force: true })
  }
}
