import type { Metadata } from 'next'
import { TableLanding } from '@/features/order/TableLanding'

export const metadata: Metadata = {
  title: 'بلدنا',
  robots: { index: false },
}

/** Table QR code target: `/t/<tableToken>` (optionally `?n=<table number>`). */
export default async function TablePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ n?: string }>
}) {
  const [{ token }, { n }] = await Promise.all([params, searchParams])
  const number = Number(n)
  return (
    <TableLanding
      token={decodeURIComponent(token)}
      number={Number.isInteger(number) && number > 0 ? number : undefined}
    />
  )
}
