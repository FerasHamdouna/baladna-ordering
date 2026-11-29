import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TablePrintSheet } from '@/features/staff/admin/TablePrintSheet'

export const metadata: Metadata = { title: 'بلدنا — أكواد الطاولات' }

export default function TablePrintPage() {
  return (
    <Suspense>
      <TablePrintSheet />
    </Suspense>
  )
}
