import type { Metadata } from 'next'
import { PaymentView } from '@/features/order/PaymentView'

export const metadata: Metadata = {
  title: 'الدفع — بلدنا',
  robots: { index: false },
}

export default async function PayPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PaymentView code={decodeURIComponent(code).toUpperCase()} />
}
