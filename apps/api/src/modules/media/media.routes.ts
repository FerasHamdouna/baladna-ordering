import type { FastifyInstance } from 'fastify'
import { HttpError } from '../../errors'
import type { MediaStorage } from '../../storage/media-storage'

/** Public menu photos written by `LocalMediaStorage`. File names are random UUIDs, so cache forever. */
export function mediaRoutes(media: MediaStorage) {
  return async function (app: FastifyInstance) {
    app.get<{ Params: { file: string } }>('/media/menu/:file', async (req, reply) => {
      const file = await media.get(`/media/menu/${req.params.file}`)
      if (!file) throw new HttpError(404, 'not_found', 'الصورة مش موجودة')
      return reply
        .header('content-type', file.contentType)
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .header('content-security-policy', "default-src 'none'")
        .send(file.data)
    })
  }
}
