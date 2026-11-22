import type { Metadata } from 'next'
import { CheckoutView } from '@/features/order/CheckoutView'

export const metadata: Metadata = {
  title: 'إتمام الطلب — بلدنا',
  robots: { index: false },
}

export default function CheckoutPage() {
  return <CheckoutView />
}
