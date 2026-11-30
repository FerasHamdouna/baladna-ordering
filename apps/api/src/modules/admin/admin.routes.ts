import {
  AdminSettingsInput,
  type AdminTableList,
  CreateTableInput,
  UpdateTableInput,
  type AdminStaffList,
  CreateStaffInput,
  CreateCategoryInput,
  MenuItemInput,
  MoveInput,
  UpdateCategoryInput,
  UpdateMenuItemInput,
  UpdateStaffInput,
  type MenuImageUpload,
  HomePhotoInput,
  HomeSectionsInput,
  OfferInput,
  UpdateHomePhotoInput,
  UpdateOfferInput,
} from '@baladna/shared'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { HttpError } from '../../errors'
import type { MediaStorage } from '../../storage/media-storage'
import { detectImage } from '../orders/image'
import type { StaffAuth } from '../staff/auth'
import {
  createCategory,
  createItem,
  deleteCategory,
  deleteItem,
  getAdminMenu,
  moveCategory,
  moveItem,
  saveItem,
  updateCategory,
  updateMenuItem,
} from './admin-menu.service'
import {
  addPhoto,
  createOffer,
  deleteOffer,
  deletePhoto,
  getAdminHome,
  moveOffer,
  movePhoto,
  updateHomeSections,
  updateOffer,
  updatePhoto,
} from './admin-home.service'
import { listRatings } from './admin-ratings.service'
import { createTable, listTables, updateTable } from './admin-tables.service'
import {
  type AdminDeps,
  createStaff,
  getAdminSettings,
  listStaff,
  updateAdminSettings,
  updateStaff,
} from './admin.service'

/** Owner settings (`/staff/admin/*`): payment accounts, hours, staff, tables, the menu and the home page. Admin only. */
export function adminRoutes(deps: AdminDeps & { media: MediaStorage }, auth: StaffAuth) {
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

    type Id = { Params: { id: string } }
    app.get('/staff/admin/menu', async () => getAdminMenu(db))

    app.post('/staff/admin/menu/categories', async (req, reply) =>
      reply.code(201).send(await createCategory(db, CreateCategoryInput.parse(req.body ?? {}))),
    )
    app.post<Id>('/staff/admin/menu/categories/:id', async (req) =>
      updateCategory(db, req.params.id, UpdateCategoryInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/menu/categories/:id/move', async (req) =>
      moveCategory(db, req.params.id, MoveInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/menu/categories/:id/delete', async (req) => deleteCategory(deps, req.params.id))

    app.post('/staff/admin/menu/items', async (req, reply) =>
      reply.code(201).send(await createItem(deps, MenuItemInput.parse(req.body ?? {}))),
    )
    app.post<Id>('/staff/admin/menu/items/:id', async (req) =>
      updateMenuItem(db, req.params.id, UpdateMenuItemInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/menu/items/:id/save', async (req) =>
      saveItem(deps, req.params.id, MenuItemInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/menu/items/:id/move', async (req) =>
      moveItem(db, req.params.id, MoveInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/menu/items/:id/delete', async (req) => deleteItem(deps, req.params.id))

    app.get('/staff/admin/home', async () => getAdminHome(deps))
    app.post('/staff/admin/home/sections', async (req) =>
      updateHomeSections(db, HomeSectionsInput.parse(req.body ?? {})),
    )
    app.post('/staff/admin/home/offers', async (req, reply) =>
      reply.code(201).send(await createOffer(deps, OfferInput.parse(req.body ?? {}))),
    )
    app.post<Id>('/staff/admin/home/offers/:id', async (req) =>
      updateOffer(deps, req.params.id, UpdateOfferInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/home/offers/:id/move', async (req) =>
      moveOffer(deps, req.params.id, MoveInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/home/offers/:id/delete', async (req) => deleteOffer(deps, req.params.id))
    app.post('/staff/admin/home/photos', async (req, reply) =>
      reply.code(201).send(await addPhoto(db, HomePhotoInput.parse(req.body ?? {}))),
    )
    app.post<Id>('/staff/admin/home/photos/:id', async (req) =>
      updatePhoto(deps, req.params.id, UpdateHomePhotoInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/home/photos/:id/move', async (req) =>
      movePhoto(deps, req.params.id, MoveInput.parse(req.body ?? {})),
    )
    app.post<Id>('/staff/admin/home/photos/:id/delete', async (req) => deletePhoto(deps, req.params.id))

    /** An item photo, already cropped and shrunk in the browser. Saved with the item afterwards. */
    app.post('/staff/admin/menu/images', async (req, reply) => {
      if (!req.isMultipart()) throw new HttpError(415, 'multipart_required', 'لازم ترفع الصورة كـ multipart/form-data')
      const part = await req.file()
      if (!part || part.fieldname !== 'image') throw new HttpError(400, 'image_required', 'اختار صورة')
      const data = await part.toBuffer() // throws 413 past the multipart file limit
      const kind = detectImage(data)
      if (!kind) throw new HttpError(415, 'not_an_image', 'الملف لازم يكون صورة JPG أو PNG أو WebP')
      const url = await deps.media.put({ data, ...kind })
      return reply.code(201).send({ url } satisfies MenuImageUpload)
    })
  }
}
