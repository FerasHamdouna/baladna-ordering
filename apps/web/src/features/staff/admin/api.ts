import {
  AdminMenu,
  AdminMenuItem,
  AdminSettings,
  type AdminSettingsInput,
  AdminStaff,
  AdminStaffList,
  type CreateStaffInput,
  type UpdateMenuItemInput,
  type UpdateStaffInput,
} from '@baladna/shared'
import { staffRequest } from '../session'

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
    menu: () => get('/staff/admin/menu', AdminMenu),
    updateItem: (id: string, body: UpdateMenuItemInput) =>
      post(`/staff/admin/menu/items/${encodeURIComponent(id)}`, AdminMenuItem, body),
  }
}
export type AdminApi = ReturnType<typeof makeAdminApi>
