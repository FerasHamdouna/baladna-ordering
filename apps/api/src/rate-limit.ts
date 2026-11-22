import type { FastifyReply, FastifyRequest } from 'fastify'
import { HttpError } from './errors'

/**
 * Minimal in-memory sliding-window rate limiter, keyed by client IP.
 *
 * Good enough for one Render instance. Limits reset on restart and are not shared between
 * instances; move to Redis/Postgres if the API ever runs more than one process. Behind a proxy,
 * set TRUST_PROXY=true so `req.ip` is the client, not the proxy.
 */
export function createRateLimiter(opts: { max: number; windowMs: number; now?: () => number }) {
  const now = opts.now ?? Date.now
  const hits = new Map<string, number[]>()

  function check(key: string): { ok: true } | { ok: false; retryAfterSec: number } {
    const t = now()
    const from = t - opts.windowMs
    const list = (hits.get(key) ?? []).filter((h) => h > from)
    if (list.length >= opts.max) {
      hits.set(key, list)
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((list[0]! + opts.windowMs - t) / 1000)) }
    }
    list.push(t)
    hits.set(key, list)
    return { ok: true }
  }

  // Drop idle keys so the map cannot grow without bound.
  const timer = setInterval(() => {
    const from = now() - opts.windowMs
    for (const [k, list] of hits) if (!list.some((h) => h > from)) hits.delete(k)
  }, opts.windowMs)
  timer.unref()

  /** Fastify preHandler. */
  async function preHandler(req: FastifyRequest, reply: FastifyReply) {
    const r = check(req.ip)
    if (!r.ok) {
      reply.header('retry-after', String(r.retryAfterSec))
      throw new HttpError(429, 'rate_limited', 'طلبات كثيرة، استنى شوي وجرّب مرة ثانية')
    }
  }

  return { check, preHandler, reset: () => hits.clear(), close: () => clearInterval(timer) }
}
export type RateLimiter = ReturnType<typeof createRateLimiter>
