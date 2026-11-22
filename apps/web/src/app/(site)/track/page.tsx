import type { Metadata } from 'next'
import { MyOrdersView } from '@/features/order/MyOrdersView'

export const metadata: Metadata = {
  title: 'تتبّع طلبي — بلدنا',
  robots: { index: false },
}

export default function MyOrdersPage() {
  return <MyOrdersView />
}
