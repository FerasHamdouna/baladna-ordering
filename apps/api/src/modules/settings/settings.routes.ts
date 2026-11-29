import { PayLaterSetting } from '@baladna/shared'
import type { FastifyInstance } from 'fastify'
import type { Db } from '../../db/client'
import type { StaffAuth } from '../staff/auth'
import { getPayLaterEnabled, getPaymentSettings, setPayLaterEnabled } from './settings.service'

export function settingsRoutes(db: Db, auth: StaffAuth) {
  return async function (app: FastifyInstance) {
    /** The restaurant's wallets for the payment screen (PRD §4). Public; short cache. */
    app.get('/settings/payment', async (_req, reply) => {
      reply.header('cache-control', 'public, max-age=60, stale-while-revalidate=600')
      return getPaymentSettings(db)
    })

    /** Cashier switch for dine-in "pay after eating" (off when the restaurant is busy). */
    app.get('/staff/settings/pay-later', { preHandler: auth.requireRole('cashier') }, async (_req, reply) => {
      reply.header('cache-control', 'no-store')
      return { enabled: await getPayLaterEnabled(db) } satisfies PayLaterSetting
    })
    app.post('/staff/settings/pay-later', { preHandler: auth.requireRole('cashier') }, async (req, reply) => {
      const { enabled } = PayLaterSetting.parse(req.body ?? {})
      reply.header('cache-control', 'no-store')
      return { enabled: await setPayLaterEnabled(db, enabled) } satisfies PayLaterSetting
    })
  }
}
