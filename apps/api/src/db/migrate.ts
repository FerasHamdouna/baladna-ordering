/** Applies pending SQL migrations from src/db/migrations (npm run db:migrate -w @baladna/api). */
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { db, sql } from './client'

const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

try {
  await migrate(db, { migrationsFolder })
  console.log('migrations applied')
} finally {
  await sql.end()
}
