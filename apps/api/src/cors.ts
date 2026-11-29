import type { Config } from './config'

const PRIVATE_LAN = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/

/**
 * Browser origins allowed to call the API: `CORS_ORIGIN`, plus, in development only, any
 * http://<private LAN IP>:<port>, so phones on the Wi-Fi keep working when the laptop's IP changes.
 */
export function isOriginAllowed(config: Pick<Config, 'CORS_ORIGIN' | 'NODE_ENV'>, origin: string) {
  if (config.CORS_ORIGIN.includes(origin)) return true
  if (config.NODE_ENV !== 'development') return false
  try {
    const u = new URL(origin)
    return u.protocol === 'http:' && PRIVATE_LAN.test(u.hostname)
  } catch {
    return false
  }
}

/** Origin callback shared by @fastify/cors and Socket.IO. Requests without an Origin pass. */
export const corsOriginFn =
  (config: Pick<Config, 'CORS_ORIGIN' | 'NODE_ENV'>) =>
  (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) =>
    cb(null, !origin || isOriginAllowed(config, origin))
