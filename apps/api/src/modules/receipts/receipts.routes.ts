import type { FastifyInstance } from 'fastify'
import { HttpError } from '../../errors'
import type { ReceiptStorage } from '../../storage/receipt-storage'
import { verifyReceiptSignature } from '../../storage/signed-url'

/**
 * Serves a receipt image only through a signed, expiring link (`signReceiptPath`). There is no
 * listing route and no static folder. Staff endpoints (cashier board) mint the links; until they
 * exist, see the README for minting one by hand in dev.
 */
export function receiptRoutes(storage: ReceiptStorage, secret: string) {
  return async function (app: FastifyInstance) {
    app.get<{ Params: { '*': string }; Querystring: { exp?: string; sig?: string } }>(
      '/receipts/*',
      async (req, reply) => {
        const key = `receipts/${req.params['*']}`
        if (!verifyReceiptSignature(key, req.query.exp, req.query.sig, secret)) {
          throw new HttpError(403, 'invalid_signature', 'الرابط منتهي أو غير صالح')
        }
        const file = await storage.get(key)
        if (!file) throw new HttpError(404, 'not_found', 'الملف غير موجود')
        return reply
          .header('content-type', file.contentType)
          .header('cache-control', 'private, no-store')
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', "default-src 'none'")
          .send(file.data)
      },
    )
  }
}
