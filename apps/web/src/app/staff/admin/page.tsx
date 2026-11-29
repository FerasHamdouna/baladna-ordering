import type { Metadata } from 'next'
import { AdminScreen } from '@/features/staff/admin/AdminScreen'

export const metadata: Metadata = { title: 'بلدنا — الإعدادات' }

export default function AdminPage() {
  return <AdminScreen />
}
