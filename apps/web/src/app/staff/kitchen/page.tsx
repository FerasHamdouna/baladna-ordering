import type { Metadata } from 'next'
import { KitchenScreen } from '@/features/staff/kitchen/KitchenScreen'

export const metadata: Metadata = { title: 'بلدنا — المطبخ' }

export default function KitchenPage() {
  return <KitchenScreen />
}
