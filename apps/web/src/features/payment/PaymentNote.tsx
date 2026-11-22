import { Fragment } from 'react'
import { BrandLabel } from '@/components/ui/BrandLabel'
import { PAYMENT_METHODS, PAYMENT_STEPS } from './payment.data'

/** «كيف بتدفع؟»: one short card on transfer + receipt payment. */
export function PaymentNote() {
  return (
    <section id="pay" aria-labelledby="pay-title" className="scroll-mt-4 py-[clamp(36px,6vw,64px)]">
      <div className="page-wrap">
        <div
          data-reveal
          className="grid items-center gap-7 rounded-[28px] border-[1.5px] border-line bg-white p-[clamp(20px,3.5vw,36px)] md:grid-cols-[1.2fr_1fr]"
        >
          <div className="grid justify-items-start gap-3">
            <BrandLabel>طرق الدفع</BrandLabel>
            <h2 id="pay-title" className="font-display text-[clamp(34px,4.6vw,64px)] leading-[1.1]">
              كيف بتدفع؟
            </h2>
            <p className="max-w-[48ch] text-[clamp(15px,1.4vw,18px)] leading-[1.7] font-medium text-muted">
              بالتحويل من <b className="text-brown">بنك فلسطين</b> أو <b className="text-brown">PalPay</b>، وبترفع صورة
              الإشعار مع طلبك، والكاشير بأكّد على طول.
            </p>
          </div>

          <div className="grid gap-3.5">
            <ul className="flex flex-wrap gap-3">
              {PAYMENT_METHODS.map((m) => (
                <li
                  key={m.name}
                  className="inline-flex items-center gap-2.5 rounded-2xl border-[1.5px] border-line bg-cream py-2.5 ps-3 pe-4 text-[17px] font-extrabold"
                >
                  <i
                    aria-hidden="true"
                    className="grid size-[38px] place-items-center rounded-xl font-display text-lg text-white not-italic"
                    style={{ background: m.color }}
                  >
                    {m.initial}
                  </i>
                  {m.name}
                </li>
              ))}
            </ul>
            <ol aria-label="الخطوات باختصار" className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
              {PAYMENT_STEPS.map((s, i) => (
                <Fragment key={s}>
                  {i > 0 && (
                    <li aria-hidden="true" className="text-muted">
                      ←
                    </li>
                  )}
                  <li className="rounded-full bg-peach px-3 py-[7px] text-orange-600">{s}</li>
                </Fragment>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}
