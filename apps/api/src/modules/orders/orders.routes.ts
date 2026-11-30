import { ArrivedInput, CreateOrderInput, type OrderRatingResponse, RatingInput, ReceiptFields } from '@baladna/shared'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../../errors'
import { cleanDeviceId } from './abuse'
import type { RateLimiter } from '../../rate-limit'
import { MAX_RECEIPT_BYTES } from './image'
import {
  choosePayLater,
  createOrder,
  getOrderPublic,
  getRating,
  markArrived,
  type OrderDeps,
  rateOrder,
  submitReceipt,
} from './orders.service'

/** Order codes look like `B-027`. Anything else is a 404 without touching the DB. */
const CODE_RE = /^B-\d{3,6}$/

function codeOf(req: FastifyRequest<{ Params: { code: string } }>) {
  const code = req.params.code.trim().toUpperCase()
  if (!CODE_RE.test(code)) throw new HttpError(404, 'order_not_found', 'ما لقينا هالطلب')
  return code
}

/** The order's access token (from `POST /orders`), sent as the `x-order-token` header. */
function tokenOf(req: FastifyRequest) {
  const t = req.headers['x-order-token']
  return typeof t === 'string' && t.length > 0 && t.length <= 128 ? t : undefined
}

export function orderRoutes(deps: OrderDeps, limits: { create: RateLimiter; receipt: RateLimiter }) {
  return async function (app: FastifyInstance) {
    app.post('/orders', { preHandler: limits.create.preHandler }, async (req, reply) => {
      const input = CreateOrderInput.parse(req.body)
      const res = await createOrder(deps, input, { deviceId: cleanDeviceId(req.headers['x-device-id']) })
      return reply.code(201).header('cache-control', 'no-store').send(res)
    })

    app.get<{ Params: { code: string }; Querystring: { token?: string } }>('/orders/:code', async (req, reply) => {
      const token = typeof req.query.token === 'string' && req.query.token ? req.query.token : tokenOf(req)
      reply.header('cache-control', 'no-store')
      return getOrderPublic(deps, codeOf(req), token)
    })

    app.post<{ Params: { code: string } }>(
      '/orders/:code/receipt',
      { preHandler: limits.receipt.preHandler },
      async (req, reply) => {
        const code = codeOf(req)
        const token = tokenOf(req)
        if (!token) throw new HttpError(401, 'token_required', 'افتح الطلب من نفس الجهاز اللي طلبت منه')
        if (!req.isMultipart())
          throw new HttpError(415, 'multipart_required', 'لازم ترفع الصورة كـ multipart/form-data')

        let file: Buffer | undefined
        const fields: Record<string, string> = {}
        for await (const part of req.parts()) {
          if (part.type === 'file') {
            if (part.fieldname !== 'receipt' || file) {
              await part.toBuffer() // drain
              throw new HttpError(400, 'unexpected_file', 'أرسل صورة وحدة باسم receipt')
            }
            file = await part.toBuffer() // throws 413 past MAX_RECEIPT_BYTES
            if (file.length === 0) file = undefined
          } else if (typeof part.value === 'string' && part.value.trim()) {
            fields[part.fieldname] = part.value
          }
        }
        const order = await submitReceipt(deps, code, token, { file, fields: ReceiptFields.parse(fields) })
        return reply.header('cache-control', 'no-store').send(order)
      },
    )

    /** Dine-in only: "I'll pay after eating" instead of a transfer now (x-order-token required). */
    app.post<{ Params: { code: string } }>('/orders/:code/pay-later', async (req, reply) => {
      const order = await choosePayLater(deps, codeOf(req), tokenOf(req))
      return reply.header('cache-control', 'no-store').send(order)
    })

    app.post<{ Params: { code: string } }>('/orders/:code/arrived', async (req, reply) => {
      const order = await markArrived(deps, codeOf(req), tokenOf(req), ArrivedInput.parse(req.body ?? {}))
      return reply.header('cache-control', 'no-store').send(order)
    })

    /** The customer's private rating of a finished order (x-order-token required). */
    app.get<{ Params: { code: string } }>('/orders/:code/rating', async (req, reply) => {
      const rating = await getRating(deps, codeOf(req), tokenOf(req))
      return reply.header('cache-control', 'no-store').send({ rating } satisfies OrderRatingResponse)
    })
    app.post<{ Params: { code: string } }>('/orders/:code/rating', async (req, reply) => {
      const rating = await rateOrder(deps, codeOf(req), tokenOf(req), RatingInput.parse(req.body ?? {}))
      return reply.code(201).header('cache-control', 'no-store').send(rating)
    })
  }
}

export const MULTIPART_LIMITS = { fileSize: MAX_RECEIPT_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 7 }
