import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import Fastify, { type FastifyServerOptions } from 'fastify'
import { ORDER_STATUS_LABEL_AR } from '@baladna/shared'
import type { Config } from './config'
import type { Db } from './db/client'
import { registerErrorHandler } from './errors'
import { menuRoutes } from './modules/menu/menu.routes'
import { MULTIPART_LIMITS, orderRoutes } from './modules/orders/orders.routes'
import { getOrderPublic, type OrderDeps, startExpirySweeper } from './modules/orders/orders.service'
import { receiptRoutes } from './modules/receipts/receipts.routes'
import { settingsRoutes } from './modules/settings/settings.routes'
import { createRateLimiter, type RateLimiter } from './rate-limit'
import { createRealtime, type Realtime } from './realtime/socket'
import { LocalReceiptStorage, type ReceiptStorage } from './storage/receipt-storage'

declare module 'fastify' {
  interface FastifyInstance {
    realtime: Realtime
    rateLimits: { create: RateLimiter; receipt: RateLimiter }
  }
}

export interface AppDeps {
  config: Config
  db: Db
  /** Defaults to local disk under RECEIPTS_DIR. */
  storage?: ReceiptStorage
  /** Injectable clock (tests). */
  now?: () => Date
}

export async function buildApp(deps: AppDeps, opts: FastifyServerOptions = {}) {
  const { config, db } = deps
  const app = Fastify({ logger: true, trustProxy: config.TRUST_PROXY, ...opts })
  registerErrorHandler(app)

  await app.register(cors, {
    origin: config.CORS_ORIGIN,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-order-token', 'if-none-match'],
  })
  await app.register(multipart, { limits: MULTIPART_LIMITS })

  const storage = deps.storage ?? new LocalReceiptStorage(config.RECEIPTS_DIR)
  const orderDeps: OrderDeps = { db, storage, now: deps.now ?? (() => new Date()), publish: () => {} }

  const realtime = createRealtime(app.server, {
    corsOrigin: config.CORS_ORIGIN,
    getOrder: (code) => getOrderPublic(orderDeps, code).catch(() => null),
  })
  orderDeps.publish = realtime.publishOrder

  const limits = {
    create: createRateLimiter({
      max: config.ORDER_RATE_LIMIT_MAX,
      windowMs: config.ORDER_RATE_LIMIT_WINDOW_SEC * 1000,
    }),
    receipt: createRateLimiter({ max: 20, windowMs: 10 * 60_000 }),
  }
  const stopSweeper = startExpirySweeper(orderDeps, 60_000, (e) => app.log.error(e, 'expiry sweep failed'))

  app.addHook('preClose', async () => realtime.close())
  app.addHook('onClose', async () => {
    stopSweeper()
    limits.create.close()
    limits.receipt.close()
  })

  /** Pinged by the keep-awake cron on Render (PRD §8). Does not touch the DB. */
  app.get('/health', async () => ({ ok: true, statuses: Object.keys(ORDER_STATUS_LABEL_AR).length }))

  await app.register(menuRoutes(db))
  await app.register(settingsRoutes(db))
  await app.register(orderRoutes(orderDeps, limits))
  await app.register(receiptRoutes(storage, config.RECEIPT_URL_SECRET))

  app.decorate('realtime', realtime)
  app.decorate('rateLimits', limits)
  return app
}
