/** API entry point (PRD §8): Fastify + Drizzle on Postgres. Socket.IO shares the HTTP server (src/realtime/). */
import { buildApp } from './app'
import { config } from './config'
import { db, sql } from './db/client'

const app = await buildApp({ config, db })

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close()
    await sql.end({ timeout: 5 })
    process.exit(0)
  })
}

try {
  await app.listen({ port: config.PORT, host: '0.0.0.0' })
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
