import type { FastifyInstance } from 'fastify'
import { getHomeContent, type HomeDeps } from '../admin/admin-home.service'

/** Public landing-page content (offers, kitchen photos, which sections show). Never cached: owner edits show at once. */
export function homeRoutes(deps: HomeDeps) {
  return async function (app: FastifyInstance) {
    app.get('/home', async (_req, reply) => {
      reply.header('cache-control', 'no-cache')
      return getHomeContent(deps)
    })
  }
}
