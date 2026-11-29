import {
  AdminSettingsInput,
  type AdminStaffList,
  CreateStaffInput,
  UpdateMenuItemInput,
  UpdateStaffInput,
} from '@baladna/shared'
import type { FastifyInstance } from 'fastify'
import type { StaffAuth } from '../staff/auth'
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

/** Owner settings (`/staff/admin/*`): payment accounts, hours, staff and the menu. Admin only. */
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

    app.get('/staff/admin/menu', async () => getAdminMenu(db))
    app.post<{ Params: { id: string } }>('/staff/admin/menu/items/:id', async (req) =>
      updateMenuItem(db, req.params.id, UpdateMenuItemInput.parse(req.body ?? {})),
    )
  }
}
