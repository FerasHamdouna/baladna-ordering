import type { Metadata } from 'next'
import { CashierScreen } from '@/features/staff/cashier/CashierScreen'

export const metadata: Metadata = { title: 'بلدنا — الكاشير' }

type Search = Promise<Record<string, string | string[] | undefined>>

export default async function CashierPage({ searchParams }: { searchParams: Search }) {
  const q = await searchParams
  return <CashierScreen demo={q.demo === '1'} />
}
