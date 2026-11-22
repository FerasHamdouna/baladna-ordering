import type { FastifyInstance } from 'fastify'
import type { Db } from '../../db/client'
import { getPaymentSettings } from './settings.service'

export function settingsRoutes(db: Db) {
  return async function (app: FastifyInstance) {
    /** The restaurant's wallets for the payment screen (PRD §4). Public; short cache. */
    app.get('/settings/payment', async (_req, reply) => {
      reply.header('cache-control', 'public, max-age=60, stale-while-revalidate=600')
      return getPaymentSettings(db)
    })
  }
}
