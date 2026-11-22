import type { FastifyInstance } from 'fastify'
import type { Db } from '../../db/client'
import { getPublicMenu } from './menu.service'

/**
 * Browsers/CDNs may reuse the menu for 60s, then serve the stale copy for up to a day while
 * revalidating in the background (and while offline/flaky). Revalidation is a cheap 304 via ETag.
 */
const MENU_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=86400, stale-if-error=604800'

export function menuRoutes(db: Db) {
  return async function (app: FastifyInstance) {
    app.get('/menu', async (req, reply) => {
      const { body, etag } = await getPublicMenu(db)
      reply.header('cache-control', MENU_CACHE_CONTROL).header('etag', etag).header('vary', 'origin')

      const ifNoneMatch = req.headers['if-none-match']
      if (ifNoneMatch && ifNoneMatch.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) {
        return reply.code(304).send()
      }
      return body
    })
  }
}
