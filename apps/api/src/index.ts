/**
 * API entry point (skeleton).
 *
 * Planned stack (PRD §8): Fastify + Socket.IO + Drizzle on Neon Postgres.
 * Until those land, this is a dependency-free server exposing /health only,
 * which is also what the keep-awake cron will ping on Render.
 */
import { createServer } from 'node:http'
import { ORDER_STATUS_LABEL_AR } from '@baladna/shared'

const PORT = Number(process.env.PORT ?? 4000)

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, statuses: Object.keys(ORDER_STATUS_LABEL_AR).length }))
    return
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: 'not_found' }))
})

server.listen(PORT, () => {
  console.log(`api listening on http://localhost:${PORT}`)
})
