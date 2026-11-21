import { SiteNav } from '@/components/layout/SiteNav'

/** Customer-facing pages (home, menu, cart, tracking). Staff screens get their own (staff) group. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteNav />
      <main>{children}</main>
    </>
  )
}
