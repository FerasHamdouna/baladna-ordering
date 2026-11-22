import cors from '@fastify/cors'
import Fastify, { type FastifyServerOptions } from 'fastify'
import { ORDER_STATUS_LABEL_AR } from '@baladna/shared'
import type { Config } from './config'
import type { Db } from './db/client'
import { menuRoutes } from './modules/menu/menu.routes'

export async function buildApp(deps: { config: Config; db: Db }, opts: FastifyServerOptions = {}) {
  const app = Fastify({ logger: true, ...opts })

  await app.register(cors, { origin: deps.config.CORS_ORIGIN, methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'] })

  /** Pinged by the keep-awake cron on Render (PRD §8). Does not touch the DB. */
  app.get('/health', async () => ({ ok: true, statuses: Object.keys(ORDER_STATUS_LABEL_AR).length }))

  await app.register(menuRoutes(deps.db))

  return app
}
