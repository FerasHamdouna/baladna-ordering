import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

// Arabic subsets only for now; Latin text falls back to the system sans.
const lalezar = localFont({
  src: './fonts/lalezar-ar.woff2',
  variable: '--font-lalezar',
  display: 'block', // the wordmark must not flash in a fallback font
})

const tajawal = localFont({
  src: [
    { path: './fonts/tajawal-500-ar.woff2', weight: '500' },
    { path: './fonts/tajawal-700-ar.woff2', weight: '700' },
    { path: './fonts/tajawal-800-ar.woff2', weight: '800' },
  ],
  variable: '--font-tajawal',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'بلدنا — الطعم على أصوله',
  description: 'مطعم ومطبخ بلدنا في غزة: شاورما، كريسبي، ومأكولات شرقية. اطلب من طاولتك أو جهّز طلبك من البيت.',
}

export const viewport: Viewport = {
  themeColor: '#EA5B2F',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth" className={`${lalezar.variable} ${tajawal.variable}`}>
      <body>{children}</body>
    </html>
  )
}
