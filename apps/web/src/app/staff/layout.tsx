import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'بلدنا — الموظفين',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#F0EFEB',
}

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return children
}
