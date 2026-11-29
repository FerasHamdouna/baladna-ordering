import {
  AdminSettingsInput,
  type AdminTableList,
  CreateTableInput,
  UpdateTableInput,
  type AdminStaffList,
  CreateStaffInput,
  UpdateMenuItemInput,
  UpdateStaffInput,
} from '@baladna/shared'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { StaffAuth } from '../staff/auth'
import { listRatings } from './admin-ratings.service'
import { createTable, listTables, updateTable } from './admin-tables.service'
import {
  type AdminDeps,
  createStaff,
  getAdminMenu,
  getAdminSettings,
  listStaff,
  updateAdminSettings,
  updateMenuItem,
  updateStaff,
} from './admin.service'

/** Owner settings (`/staff/admin/*`): payment accounts, hours, staff, tables and the menu. Admin only. */
export function adminRoutes(deps: AdminDeps, auth: StaffAuth) {
  const { db } = deps
  return async function (app: FastifyInstance) {
    app.addHook('preHandler', auth.requireRole('admin'))
    app.addHook('onSend', async (_req, reply) => {
      reply.header('cache-control', 'no-store')
    })

    app.get('/staff/admin/settings', async () => getAdminSettings(db))
    app.post('/staff/admin/settings', async (req) => updateAdminSettings(db, AdminSettingsInput.parse(req.body ?? {})))

    app.get('/staff/admin/staff', async () => ({ staff: await listStaff(db) }) satisfies AdminStaffList)
    app.post('/staff/admin/staff', async (req, reply) => {
      const created = await createStaff(db, CreateStaffInput.parse(req.body ?? {}))
      return reply.code(201).send(created)
    })
    app.post<{ Params: { id: string } }>('/staff/admin/staff/:id', async (req) =>
      updateStaff(deps, req.staff!.id, req.params.id, UpdateStaffInput.parse(req.body ?? {})),
    )

    app.get('/staff/admin/tables', async () => ({ tables: await listTables(db) }) satisfies AdminTableList)
    app.post('/staff/admin/tables', async (req, reply) =>
      reply.code(201).send(await createTable(db, CreateTableInput.parse(req.body ?? {}))),
    )
    app.post<{ Params: { id: string } }>('/staff/admin/tables/:id', async (req) =>
      updateTable(db, req.params.id, UpdateTableInput.parse(req.body ?? {})),
    )

    app.get<{ Querystring: { stars?: string } }>('/staff/admin/ratings', async (req) => {
      const stars = z.coerce
        .number()
        .int()
        .min(1)
        .max(5)
        .optional()
        .parse(req.query.stars || undefined)
      return listRatings(db, stars)
    })

    app.get('/staff/admin/menu', async () => getAdminMenu(db))
    app.post<{ Params: { id: string } }>('/staff/admin/menu/items/:id', async (req) =>
      updateMenuItem(db, req.params.id, UpdateMenuItemInput.parse(req.body ?? {})),
    )
  }
}
