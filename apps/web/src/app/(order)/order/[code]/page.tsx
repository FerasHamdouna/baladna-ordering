import type { Metadata } from 'next'
import { TrackingView } from '@/features/order/TrackingView'

export const metadata: Metadata = {
  title: 'تتبّع طلبك — بلدنا',
  robots: { index: false },
}

export default async function TrackPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <TrackingView code={decodeURIComponent(code).toUpperCase()} />
}
