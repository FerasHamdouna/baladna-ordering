import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { config } from '../config'
import * as schema from './schema'

/** One small pool: Neon free tier and Render free instances are both tiny. */
export const sql = postgres(config.DATABASE_URL, { max: 5, idle_timeout: 20, connect_timeout: 10 })

export const db = drizzle(sql, { schema })

export type Db = typeof db
