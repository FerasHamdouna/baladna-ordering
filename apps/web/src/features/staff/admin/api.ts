import {
  AdminHome,
  AdminOffer,
  HomePhoto,
  HomeSections,
  type HomePhotoInput,
  type HomeSectionsInput,
  type OfferInput,
  type UpdateHomePhotoInput,
  type UpdateOfferInput,
  AdminCategory,
  AdminMenu,
  AdminMenuItem,
  AdminRatings,
  AdminSettings,
  type AdminSettingsInput,
  AdminStaff,
  AdminStaffList,
  AdminTable,
  AdminTableList,
  type CreateTableInput,
  type UpdateTableInput,
  type CreateStaffInput,
  type CreateCategoryInput,
  MenuDeleteResult,
  MenuImageUpload,
  type MenuItemInput,
  type MoveInput,
  type UpdateCategoryInput,
  type UpdateMenuItemInput,
  type UpdateStaffInput,
} from '@baladna/shared'
import { staffRequest } from '../session'

/** `{ deleted: true }`: nothing in it to check. */
const Deleted = { parse: (d: unknown) => d as { deleted: true } }

/** `/staff/admin/*` calls for one admin session. */
export function makeAdminApi(token: string) {
  const get = <T>(path: string, schema: { parse: (d: unknown) => T }) => staffRequest(path, schema, { token })
  const post = <T>(path: string, schema: { parse: (d: unknown) => T }, body: unknown) =>
    staffRequest(path, schema, { token, method: 'POST', body })
  return {
    settings: () => get('/staff/admin/settings', AdminSettings),
    saveSettings: (body: AdminSettingsInput) => post('/staff/admin/settings', AdminSettings, body),
    staff: () => get('/staff/admin/staff', AdminStaffList),
    addStaff: (body: CreateStaffInput) => post('/staff/admin/staff', AdminStaff, body),
    updateStaff: (id: string, body: UpdateStaffInput) =>
      post(`/staff/admin/staff/${encodeURIComponent(id)}`, AdminStaff, body),
    tables: () => get('/staff/admin/tables', AdminTableList),
    addTable: (body: CreateTableInput) => post('/staff/admin/tables', AdminTable, body),
    updateTable: (id: string, body: UpdateTableInput) =>
      post(`/staff/admin/tables/${encodeURIComponent(id)}`, AdminTable, body),
    ratings: (stars?: number) => get(`/staff/admin/ratings${stars ? `?stars=${stars}` : ''}`, AdminRatings),
    menu: () => get('/staff/admin/menu', AdminMenu),
    updateItem: (id: string, body: UpdateMenuItemInput) =>
      post(`/staff/admin/menu/items/${encodeURIComponent(id)}`, AdminMenuItem, body),
    addCategory: (body: CreateCategoryInput) => post('/staff/admin/menu/categories', AdminCategory, body),
    updateCategory: (id: string, body: UpdateCategoryInput) =>
      post(`/staff/admin/menu/categories/${encodeURIComponent(id)}`, AdminCategory, body),
    moveCategory: (id: string, direction: MoveInput['direction']) =>
      post(`/staff/admin/menu/categories/${encodeURIComponent(id)}/move`, AdminMenu, { direction }),
    deleteCategory: (id: string) =>
      post(`/staff/admin/menu/categories/${encodeURIComponent(id)}/delete`, MenuDeleteResult, {}),
    addItem: (body: MenuItemInput & { categoryId: string }) => post('/staff/admin/menu/items', AdminMenuItem, body),
    saveItem: (id: string, body: MenuItemInput) =>
      post(`/staff/admin/menu/items/${encodeURIComponent(id)}/save`, AdminMenuItem, body),
    moveItem: (id: string, direction: MoveInput['direction']) =>
      post(`/staff/admin/menu/items/${encodeURIComponent(id)}/move`, AdminCategory, { direction }),
    deleteItem: (id: string) => post(`/staff/admin/menu/items/${encodeURIComponent(id)}/delete`, MenuDeleteResult, {}),
    home: () => get('/staff/admin/home', AdminHome),
    saveSections: (body: HomeSectionsInput) => post('/staff/admin/home/sections', HomeSections, body),
    addOffer: (body: OfferInput) => post('/staff/admin/home/offers', AdminOffer, body),
    updateOffer: (id: string, body: UpdateOfferInput) =>
      post(`/staff/admin/home/offers/${encodeURIComponent(id)}`, AdminOffer, body),
    moveOffer: (id: string, direction: MoveInput['direction']) =>
      post(`/staff/admin/home/offers/${encodeURIComponent(id)}/move`, AdminHome, { direction }),
    deleteOffer: (id: string) => post(`/staff/admin/home/offers/${encodeURIComponent(id)}/delete`, Deleted, {}),
    addPhoto: (body: HomePhotoInput) => post('/staff/admin/home/photos', HomePhoto, body),
    updatePhoto: (id: string, body: UpdateHomePhotoInput) =>
      post(`/staff/admin/home/photos/${encodeURIComponent(id)}`, HomePhoto, body),
    movePhoto: (id: string, direction: MoveInput['direction']) =>
      post(`/staff/admin/home/photos/${encodeURIComponent(id)}/move`, AdminHome, { direction }),
    deletePhoto: (id: string) => post(`/staff/admin/home/photos/${encodeURIComponent(id)}/delete`, Deleted, {}),
    uploadImage: (image: Blob) => {
      const form = new FormData()
      form.append('image', image, image.type === 'image/jpeg' ? 'item.jpg' : 'item.webp')
      return post('/staff/admin/menu/images', MenuImageUpload, form)
    },
  }
}
export type AdminApi = ReturnType<typeof makeAdminApi>
