'use client'

import type { AdminTable } from '@baladna/shared'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useStaffSession } from '../session'
import { makeAdminApi } from './api'
import { isLocalOrigin, QrCode, tableUrl } from './QrCode'

const noop = () => () => {}
const PER_PAGE = 6

/**
 * A4 sheets of table cards (2 × 3 per page, dashed cut lines), printed from the browser or saved
 * as PDF. `?ids=<id>,<id>` prints only those tables; otherwise every active table.
 */
export function TablePrintSheet() {
  const router = useRouter()
  const params = useSearchParams()
  const session = useStaffSession()
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => '',
  )
  const [tables, setTables] = useState<AdminTable[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (session === null) router.replace('/staff/login?next=/staff/admin%23tables')
    if (!session || session.staff.role !== 'admin') return
    const only = params.get('ids')?.split(',').filter(Boolean)
    makeAdminApi(session.token)
      .tables()
      .then((r) => setTables(r.tables.filter((t) => t.isActive && (!only || only.includes(t.id)))))
      .catch((e: Error) => setError(e.message || 'ما قدرنا نجيب الطاولات'))
  }, [session, router, params])

  if (session && session.staff.role !== 'admin') return <p className="p-8">هالصفحة للمدير بس.</p>
  if (error) return <p className="p-8 font-bold text-orange-600">{error}</p>
  if (!tables || !origin) return <p className="p-8">عم نجهّز الأكواد…</p>

  const pages: AdminTable[][] = []
  for (let i = 0; i < tables.length; i += PER_PAGE) pages.push(tables.slice(i, i + PER_PAGE))

  return (
    <div className="min-h-dvh bg-[#e9e4df] py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 0 } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center gap-3 px-4">
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-orange px-5 py-3 font-extrabold text-white shadow-sm hover:bg-orange-600"
        >
          اطبع / احفظ PDF
        </button>
        <span className="font-bold text-brown">
          {tables.length} {tables.length === 1 ? 'طاولة' : 'طاولات'} · {pages.length}{' '}
          {pages.length === 1 ? 'صفحة' : 'صفحات'} A4
        </span>
        {isLocalOrigin(origin) && (
          <span className="rounded-lg bg-[#faf0de] px-3 py-2 text-sm font-bold text-[#8e6118]">
            تنبيه: الأكواد مربوطة بـ <span dir="ltr">{new URL(origin).host}</span> وبتشتغل عالواي فاي بس. اطبع من
            الدومين الحقيقي.
          </span>
        )}
      </div>

      {pages.map((page, p) => (
        <div
          key={p}
          className="mx-auto mb-6 grid h-[297mm] w-[210mm] grid-cols-2 grid-rows-3 bg-white shadow-lg print:mb-0 print:shadow-none"
          style={{ breakAfter: p < pages.length - 1 ? 'page' : 'auto' }}
        >
          {page.map((t) => (
            <article
              key={t.id}
              className="flex flex-col items-center justify-center gap-[3mm] border border-dashed border-[#d8cfc8] p-[6mm] text-center"
            >
              <div className="flex items-center gap-[2.5mm]">
                <span className="grid size-[10mm] place-items-center rounded-[3mm] bg-orange font-display text-[6mm] text-white">
                  ب
                </span>
                <span className="font-display text-[9mm] leading-none text-orange">بلدنا</span>
              </div>
              <QrCode value={tableUrl(origin, t.qrToken)} className="size-[52mm]" title={`QR طاولة ${t.number}`} />
              <p className="text-[4.6mm] font-extrabold text-brown">امسح الكود واطلب من جوالك</p>
              <p className="rounded-full bg-orange px-[6mm] py-[1.5mm] text-[6mm] font-extrabold text-white">
                طاولة {t.number}
              </p>
            </article>
          ))}
        </div>
      ))}
    </div>
  )
}
