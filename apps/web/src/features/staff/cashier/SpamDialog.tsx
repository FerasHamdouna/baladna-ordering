'use client'

import type { StaffOrder } from '@baladna/shared'
import { useEffect, useRef } from 'react'
import { Icon } from './Icon'
import s from './cashier.module.css'

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ')

/** Confirms «طلب وهمي»: calls off this order and the sender's other unpaid ones, blocks them a day. */
export function SpamDialog({
  order,
  onClose,
  onConfirm,
}: {
  order: StaffOrder
  onClose: () => void
  onConfirm: () => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => cancel.current?.focus(), [])
  const who = order.phone ? `الرقم ${order.phone} وهالجهاز` : 'هالجهاز'
  return (
    <div className={s.dlg} role="alertdialog" aria-modal="true" aria-labelledby="spamTtl">
      <div className={cx(s.scrim, s.on)} onClick={onClose} aria-hidden="true" />
      <div className={s.dlgBox}>
        <div className={s.dlgH}>
          <h2 id="spamTtl">
            <span className={s.ltr}>{order.code}</span> طلب وهمي؟
          </h2>
          <button className={cx(s.btn, s.ghost, s.iconBtn)} aria-label="سكّر" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className={s.dlgB}>
          <p>بنلغي هالطلب وكل الطلبات اللي لسا ما اندفعت من {who}، وما بيقدروا يطلبوا لمدة 24 ساعة.</p>
          <p className={s.hint}>استعمله بس لما تكون متأكد: الزبون الحقيقي رح يتضايق.</p>
        </div>
        <div className={s.dlgF}>
          <button ref={cancel} className={s.btn} onClick={onClose}>
            رجوع
          </button>
          <button className={cx(s.btn, s.bad, s.solid, s.big)} onClick={onConfirm}>
            إلغاء وحظر
          </button>
        </div>
      </div>
    </div>
  )
}
