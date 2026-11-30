import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import Fastify, { type FastifyServerOptions } from 'fastify'
import { ORDER_STATUS_LABEL_AR, STAFF_SOCKET_EVENTS } from '@baladna/shared'
import type { Config } from './config'
import type { Db } from './db/client'
import { corsOriginFn } from './cors'
import { registerErrorHandler } from './errors'
import { adminRoutes } from './modules/admin/admin.routes'
import { homeRoutes } from './modules/home/home.routes'
import { mediaRoutes } from './modules/media/media.routes'
import { menuRoutes } from './modules/menu/menu.routes'
import { MULTIPART_LIMITS, orderRoutes } from './modules/orders/orders.routes'
import { getOrderPublic, type OrderDeps, startExpirySweeper, toOrderPublic } from './modules/orders/orders.service'
import { receiptRoutes } from './modules/receipts/receipts.routes'
import { settingsRoutes } from './modules/settings/settings.routes'
import { createLoginLockout, createStaffAuth, type LoginLockout } from './modules/staff/auth'
import { staffOrderRoutes } from './modules/staff/staff-orders.routes'
import { isInKitchen, type StaffOrderDeps, toKitchenOrder, toStaffOrder } from './modules/staff/staff-orders.service'
import { staffAuthRoutes } from './modules/staff/staff.routes'
import { tableCallRoutes } from './modules/table-calls/table-calls'
import { tableRoutes } from './modules/tables/tables.routes'
import { createRateLimiter, type RateLimiter } from './rate-limit'
import { createRealtime, type Realtime } from './realtime/socket'
import { CloudinaryMediaStorage, CloudinaryReceiptStorage, parseCloudinaryUrl } from './storage/cloudinary'
import { LocalMediaStorage, type MediaStorage } from './storage/media-storage'
import { LocalReceiptStorage, type ReceiptStorage } from './storage/receipt-storage'

declare module 'fastify' {
  interface FastifyInstance {
    realtime: Realtime
    rateLimits: {
      create: RateLimiter
      receipt: RateLimiter
      tableCall: RateLimiter
      tableFind: RateLimiter
      staffLogin: LoginLockout
    }
  }
}

export interface AppDeps {
  config: Config
  db: Db
  /** Defaults to local disk under RECEIPTS_DIR. */
  storage?: ReceiptStorage
  /** Public menu photos. Defaults to local disk under MEDIA_DIR. */
  media?: MediaStorage
  /** Injectable clock (tests). */
  now?: () => Date
}

export async function buildApp(deps: AppDeps, opts: FastifyServerOptions = {}) {
  const { config, db } = deps
  const app = Fastify({ logger: true, trustProxy: config.TRUST_PROXY, ...opts })
  registerErrorHandler(app)

  await app.register(cors, {
    origin: corsOriginFn(config),
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-order-token', 'x-device-id', 'if-none-match', 'authorization'],
    // The staff session cookie (fetch(..., { credentials: 'include' })).
    credentials: true,
  })
  app.decorateRequest('staff', null)
  await app.register(multipart, { limits: MULTIPART_LIMITS })

  const cloud = config.CLOUDINARY_URL ? parseCloudinaryUrl(config.CLOUDINARY_URL) : null
  const storage =
    deps.storage ?? (cloud ? new CloudinaryReceiptStorage(cloud) : new LocalReceiptStorage(config.RECEIPTS_DIR))
  const media = deps.media ?? (cloud ? new CloudinaryMediaStorage(cloud) : new LocalMediaStorage(config.MEDIA_DIR))
  const now = deps.now ?? (() => new Date())
  const orderDeps: OrderDeps = { db, storage, now, publish: () => {} }
  const staffAuth = createStaffAuth(db, config)

  const realtime = createRealtime(app.server, {
    corsOrigin: corsOriginFn(config),
    getOrder: (code) => getOrderPublic(orderDeps, code).catch(() => null),
    authenticateStaff: (token) => staffAuth.authenticate(token),
  })
  // Every order change fans out to the customer's room and the staff rooms, each in its own shape.
  orderDeps.publish = (order, event) => {
    try {
      const at = now().getTime()
      realtime.publishOrder(toOrderPublic(order))
      realtime.publishStaff(
        'cashier',
        event === 'new' ? STAFF_SOCKET_EVENTS.orderNew : STAFF_SOCKET_EVENTS.orderUpdated,
        toStaffOrder(order, config, at),
      )
      // The kitchen hears about orders on its screen, and once more when one leaves it (handed over).
      if (event === 'updated' && (isInKitchen(order) || order.status === 'served' || order.status === 'picked_up')) {
        realtime.publishStaff('kitchen', STAFF_SOCKET_EVENTS.orderUpdated, toKitchenOrder(order, at))
      }
    } catch (e) {
      app.log.error(e, 'order publish failed')
    }
  }
  const staffOrderDeps: StaffOrderDeps = { ...orderDeps, config }

  const limits = {
    create: createRateLimiter({
      max: config.ORDER_RATE_LIMIT_MAX,
      windowMs: config.ORDER_RATE_LIMIT_WINDOW_SEC * 1000,
    }),
    receipt: createRateLimiter({ max: 20, windowMs: 10 * 60_000 }),
    tableCall: createRateLimiter({ max: 6, windowMs: 5 * 60_000 }),
    tableFind: createRateLimiter({ max: 8, windowMs: 10 * 60_000 }),
    staffLogin: createLoginLockout({
      max: config.STAFF_LOGIN_MAX_FAILURES,
      windowMs: config.STAFF_LOGIN_LOCKOUT_SEC * 1000,
    }),
  }
  const stopSweeper = startExpirySweeper(orderDeps, 60_000, (e) => app.log.error(e, 'expiry sweep failed'))

  app.addHook('preClose', async () => realtime.close())
  app.addHook('onClose', async () => {
    stopSweeper()
    limits.create.close()
    limits.receipt.close()
    limits.tableCall.close()
    limits.tableFind.close()
    limits.staffLogin.close()
  })

  /** Pinged by the keep-awake cron on Render (PRD §8). Does not touch the DB. */
  app.get('/health', async () => ({ ok: true, statuses: Object.keys(ORDER_STATUS_LABEL_AR).length }))

  await app.register(menuRoutes(db))
  await app.register(homeRoutes({ db, media, now }))
  await app.register(mediaRoutes(media))
  await app.register(tableRoutes(db, limits.tableFind))
  await app.register(settingsRoutes(db, staffAuth))
  await app.register(orderRoutes(orderDeps, limits))
  await app.register(receiptRoutes(storage, config.RECEIPT_URL_SECRET))
  await app.register(staffAuthRoutes({ db, config, auth: staffAuth, lockout: limits.staffLogin }))
  await app.register(staffOrderRoutes(staffOrderDeps, staffAuth))
  await app.register(adminRoutes({ db, media, now, disconnectStaff: (id) => realtime.disconnectStaff(id) }, staffAuth))
  await app.register(
    tableCallRoutes(
      {
        db,
        now,
        publish: (call, event) =>
          realtime.publishStaff(
            'cashier',
            event === 'new' ? STAFF_SOCKET_EVENTS.tableCallNew : STAFF_SOCKET_EVENTS.tableCallResolved,
            call,
          ),
      },
      staffAuth,
      limits.tableCall,
    ),
  )

  app.decorate('realtime', realtime)
  app.decorate('rateLimits', limits)
  return app
}
