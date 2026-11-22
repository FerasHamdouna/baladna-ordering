import type { FastifyError, FastifyInstance } from 'fastify'
import { ZodError } from 'zod'

/** An expected failure with an HTTP status, a stable machine `error` code and an Arabic `message`. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
  }
}

/** Every error leaves as `ApiError` from `@baladna/shared`: `{ error, message, details? }`. */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError | HttpError | ZodError, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message, details: err.details })
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: 'validation_failed',
        message: 'البيانات المرسلة غير صحيحة',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      })
    }
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500
    if (status >= 500) {
      req.log.error(err)
      return reply.code(status).send({ error: 'internal_error', message: 'صار خطأ بالسيرفر، حاول مرة ثانية' })
    }
    if (status === 413) return reply.code(413).send({ error: 'too_large', message: 'حجم الملف كبير (الحد 5 ميغا)' })
    return reply.code(status).send({ error: err.code ?? 'bad_request', message: err.message })
  })
}
