import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

// Load apps/api/.env when present (local dev). On Render the variables come from the dashboard.
const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL must be a postgres:// URL'),
  /** Comma-separated list of allowed browser origins, e.g. "http://localhost:3000,https://baladna.vercel.app". */
  CORS_ORIGIN: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  /** Trust X-Forwarded-For (set to true on Render so rate limits see the real client IP). */
  TRUST_PROXY: z.stringbool().default(false),
  /** Max orders per IP per window (in-memory limiter, see src/rate-limit.ts). Generous: restaurant Wi-Fi shares one IP. */
  ORDER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  ORDER_RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().positive().default(600),
  /** Local receipt storage (dev). Keep it out of git. */
  RECEIPTS_DIR: z
    .string()
    .default(fileURLToPath(new URL('../storage/receipts', import.meta.url)))
    .transform((v) => resolve(v)),
  /** Local storage for public menu photos (dev). Keep it out of git. */
  MEDIA_DIR: z
    .string()
    .default(fileURLToPath(new URL('../storage/media', import.meta.url)))
    .transform((v) => resolve(v)),
  /**
   * cloudinary://<api_key>:<api_secret>@<cloud_name>. When set, photos and receipts go to
   * Cloudinary instead of the local folders above. Required in production: Render's disk is
   * wiped on every restart.
   */
  CLOUDINARY_URL: z.preprocess(
    // Cloudinary's dashboard copies the whole line (`CLOUDINARY_URL=cloudinary://...`), sometimes quoted.
    (v) =>
      typeof v === 'string'
        ? v
            .trim()
            .replace(/^CLOUDINARY_URL\s*=\s*/i, '')
            .replace(/^["']|["']$/g, '') || undefined
        : v,
    z
      .string()
      .regex(
        /^cloudinary:\/\/\d+:[^@<>*\s]+@[\w-]+$/,
        'CLOUDINARY_URL must be cloudinary://<api_key>:<api_secret>@<cloud_name> with the real secret (not ***** or <your_api_secret>)',
      )
      .optional(),
  ),
  /** HMAC key for signed receipt URLs. Required (32+ chars) in production. */
  RECEIPT_URL_SECRET: z.string().min(32).optional(),
  /** Lifetime of a signed receipt URL. */
  RECEIPT_URL_TTL_SEC: z.coerce.number().int().positive().default(300),
  /** HMAC key for staff sessions (cookie + bearer token). Required (32+ chars) in production. */
  STAFF_SESSION_SECRET: z.string().min(32).optional(),
  /** Staff session lifetime (one long shift). */
  STAFF_SESSION_TTL_HOURS: z.coerce
    .number()
    .positive()
    .max(24 * 7)
    .default(14),
  /**
   * SameSite of the staff cookie. `none` (forces Secure) when the web app and the API are on
   * different sites, e.g. Vercel + Render; `lax` works for localhost and same-site deployments.
   */
  STAFF_COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  /** Failed PIN attempts allowed per IP before a lockout, and the lockout window. */
  STAFF_LOGIN_MAX_FAILURES: z.coerce.number().int().positive().default(5),
  STAFF_LOGIN_LOCKOUT_SEC: z.coerce.number().int().positive().default(900),
})

export type Config = z.infer<typeof EnvSchema> & { RECEIPT_URL_SECRET: string; STAFF_SESSION_SECRET: string }

/** Parses an env-like object. Exported for tests. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    console.error(`Invalid environment configuration:\n${issues}\nSee apps/api/.env.example.`)
    process.exit(1)
  }
  const cfg = parsed.data
  if (!cfg.CLOUDINARY_URL && cfg.NODE_ENV === 'production') {
    console.error(
      'CLOUDINARY_URL is required in production (local uploads vanish on restart). See apps/api/.env.example.',
    )
    process.exit(1)
  }
  if (!cfg.RECEIPT_URL_SECRET) {
    if (cfg.NODE_ENV === 'production') {
      console.error('RECEIPT_URL_SECRET (32+ chars) is required in production. See apps/api/.env.example.')
      process.exit(1)
    }
    cfg.RECEIPT_URL_SECRET = 'dev-only-receipt-secret-do-not-use-in-production'
  }
  if (!cfg.STAFF_SESSION_SECRET) {
    if (cfg.NODE_ENV === 'production') {
      console.error('STAFF_SESSION_SECRET (32+ chars) is required in production. See apps/api/.env.example.')
      process.exit(1)
    }
    cfg.STAFF_SESSION_SECRET = 'dev-only-staff-session-secret-do-not-use-in-production'
  }
  return cfg as Config
}

export const config = loadConfig()
