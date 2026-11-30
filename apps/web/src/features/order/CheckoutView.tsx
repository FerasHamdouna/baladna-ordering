'use client'

import { CreateOrderInput, type MenuResponse, type OrderType } from '@baladna/shared'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { cart, useCart } from '@/features/cart/cart.store'
import { api, ApiRequestError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import {
  checkoutDraft,
  lastPaymentMethod,
  recentOrders,
  tableSession,
  useHydrated,
  useTableSession,
} from './order.storage'
import { lineDetails, OrderShell, PageMessage, styles as s, SummaryLines } from './parts'
import { resolveCart } from './resolveCart'
import { TablePicker } from './TablePicker'

const PICKUP_CHOICES = ['asap', '30', '60', 'custom'] as const
type PickupChoice = (typeof PICKUP_CHOICES)[number]

const TYPES: Array<{ type: OrderType; em: string; title: string; sub: string }> = [
  { type: 'dine_in', em: '🪑', title: 'بالمطعم', sub: 'على طاولتي' },
  { type: 'pickup', em: '🛍️', title: 'استلام', sub: 'بمرّ آخده' },
  { type: 'preorder', em: '🚶', title: 'طلب مسبق', sub: 'بيجهز لما أوصل' },
]

const PICKUP_CHIPS: Array<{ id: PickupChoice; label: string }> = [
  { id: 'asap', label: 'بأسرع وقت (~20 د)' },
  { id: '30', label: 'بعد 30 دقيقة' },
  { id: '60', label: 'بعد ساعة' },
  { id: 'custom', label: 'وقت ثاني…' },
]

const ERR = {
  name: 'اكتب اسمك (حرفين على الأقل)',
  phone: 'الرقم لازم يكون 10 أرقام ويبدأ بـ 059 أو 056',
  time: 'اختار وقت بعد 20 دقيقة على الأقل، وخلال 12 ساعة',
  table: 'امسح الـ QR اللي على طاولتك عشان نعرف وين نجيب الطلب.',
}

/** Arabic-Indic / Persian digits → Latin, and drop spaces and dashes. */
function normalizePhone(v: string) {
  return v
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '')
}

const isLocalMobile = (v: string) => /^05[69]\d{7}$/.test(normalizePhone(v))

function pickupIso(choice: PickupChoice, custom: string): string | null {
  const now = Date.now()
  if (choice !== 'custom') return new Date(now + (choice === 'asap' ? 20 : Number(choice)) * 60_000).toISOString()
  const m = /^(\d{2}):(\d{2})$/.exec(custom)
  if (!m) return null
  const t = new Date()
  t.setHours(Number(m[1]), Number(m[2]), 0, 0)
  if (t.getTime() < now) t.setDate(t.getDate() + 1) // "01:00" late at night means tomorrow
  const ahead = t.getTime() - now
  return ahead >= 15 * 60_000 && ahead <= 12 * 3_600_000 ? t.toISOString() : null
}

type Errors = Partial<Record<'name' | 'phone' | 'time' | 'table' | 'form', string>>

export function CheckoutView() {
  const router = useRouter()
  const hydrated = useHydrated()
  const { lines, total } = useCart()
  const table = useTableSession()

  // What the customer typed before leaving (to scan the table QR, back to the cart…) comes back.
  // Read on the client's first render only; the server renders the skeleton below either way.
  const [draft] = useState(() => checkoutDraft.get())
  const [typeChoice, setType] = useState<OrderType | null>(draft?.type ?? null)
  const type: OrderType = typeChoice ?? (table ? 'dine_in' : 'pickup')
  const [name, setName] = useState(draft?.name ?? '')
  const [phone, setPhone] = useState(draft?.phone ?? '')
  const [pickup, setPickup] = useState<PickupChoice>(
    PICKUP_CHOICES.includes(draft?.pickup as PickupChoice) ? (draft!.pickup as PickupChoice) : 'asap',
  )
  const [customTime, setCustomTime] = useState(draft?.customTime ?? '')
  const [note, setNote] = useState(draft?.note ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const busy = useRef(false)
  const menu = useRef<Promise<MenuResponse> | null>(null)

  const needsMenu = lines.some((l) => !/^[0-9a-f-]{36}$/i.test(l.itemId))
  // Start loading the API menu early (slow network): it maps cart lines to the API's ids.
  useEffect(() => {
    if (needsMenu && !menu.current) menu.current = api.getMenu()
    menu.current?.catch(() => {
      menu.current = null
    })
  }, [needsMenu])

  useEffect(() => {
    if (!done) checkoutDraft.set({ type: typeChoice, name, phone, pickup, customTime, note })
  }, [done, typeChoice, name, phone, pickup, customTime, note])

  if (!hydrated) {
    return (
      <OrderShell title="إتمام الطلب" step={1} backHref="/cart">
        {null}
      </OrderShell>
    )
  }
  if (done) {
    return (
      <OrderShell title="إتمام الطلب" step={1} backHref="/cart">
        <PageMessage title="تم! بنفتح صفحة الدفع…" icon="🧾" />
      </OrderShell>
    )
  }
  if (lines.length === 0) {
    return (
      <OrderShell title="إتمام الطلب" step={1} backHref="/menu">
        <PageMessage title="السلة فاضية" icon="🛒">
          <p className={s.hint}>اختار أكلك من المنيو أول، وبعدين كمّل الطلب من هون.</p>
          <ButtonLink href="/menu">تصفّح المنيو</ButtonLink>
        </PageMessage>
      </OrderShell>
    )
  }

  const clear = (k: keyof Errors) => setErrors((e) => ({ ...e, [k]: undefined, form: undefined }))

  async function submit() {
    if (busy.current) return
    const next: Errors = {}
    const trimmedName = name.trim()
    if (type === 'dine_in' && !table) next.table = ERR.table
    if (type !== 'dine_in' && trimmedName.length < 2) next.name = ERR.name
    if (type === 'dine_in' && trimmedName.length === 1) next.name = ERR.name
    if (type !== 'dine_in' && !isLocalMobile(phone)) next.phone = ERR.phone
    const pickupTime = type === 'pickup' ? pickupIso(pickup, customTime) : null
    if (type === 'pickup' && !pickupTime) next.time = ERR.time
    if (Object.keys(next).length) {
      setErrors(next)
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus())
      return
    }

    busy.current = true
    setSubmitting(true)
    setErrors({})
    let names: string[] = []
    try {
      let menuData: MenuResponse | null = null
      if (needsMenu) {
        menu.current ??= api.getMenu()
        menuData = await menu.current
      }
      const resolved = resolveCart(lines, menuData)
      if (!resolved.ok) {
        setErrors({ form: `مش متوفر حالياً: ${resolved.missing.join('، ')}. احذفه من السلة وكمّل.` })
        return
      }
      names = resolved.names

      const base = {
        items: resolved.items,
        note: note.trim() || undefined,
        // Chosen again on the payment screen; this is only the starting value.
        paymentMethod: lastPaymentMethod.get(),
      }
      const input: CreateOrderInput =
        type === 'dine_in'
          ? { ...base, type, tableToken: table!.token, customerName: trimmedName || undefined }
          : type === 'pickup'
            ? { ...base, type, customerName: trimmedName, phone: normalizePhone(phone), pickupTime: pickupTime! }
            : { ...base, type, customerName: trimmedName, phone: normalizePhone(phone) }

      const parsed = CreateOrderInput.safeParse(input)
      if (!parsed.success) {
        const paths = parsed.error.issues.map((i) => String(i.path[0]))
        setErrors({
          name: paths.includes('customerName') ? ERR.name : undefined,
          phone: paths.includes('phone') ? ERR.phone : undefined,
          time: paths.includes('pickupTime') ? ERR.time : undefined,
          form: 'في معلومات ناقصة أو غلط. راجع الطلب وجرّب كمان مرة.',
        })
        return
      }

      const { order, accessToken } = await api.createOrder(input)
      recentOrders.add({
        code: order.code,
        token: accessToken,
        type: order.type,
        total: order.total,
        createdAt: order.timestamps.createdAt,
      })
      checkoutDraft.clear()
      setDone(true)
      router.replace(`/order/${encodeURIComponent(order.code)}/pay`)
      cart.clear()
    } catch (e) {
      const err = e instanceof ApiRequestError ? e : null
      if (err?.code === 'invalid_table') tableSession.clear()
      const index = (err?.details as { index?: number } | undefined)?.index
      const where = typeof index === 'number' && names[index] ? ` («${names[index]}»)` : ''
      setErrors({ form: (err?.message ?? 'صار خلل. جرّب كمان مرة.') + where })
    } finally {
      busy.current = false
      setSubmitting(false)
    }
  }

  const summary = lines.map((l) => ({
    key: l.key,
    qty: l.qty,
    name: l.nameAr,
    details: lineDetails(l.variantLabel, l.addons, l.note),
    total: l.unitPrice * l.qty,
  }))

  return (
    <OrderShell title="إتمام الطلب" step={1} backHref="/cart">
      <main className={s.page}>
        <section className={s.card}>
          <h2>وين بدك طلبك؟</h2>
          <div className={s.types} role="radiogroup" aria-label="نوع الطلب">
            {TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                role="radio"
                aria-checked={type === t.type}
                className={s.type}
                onClick={() => {
                  setType(t.type)
                  setErrors({})
                }}
              >
                <span className={s.em} aria-hidden="true">
                  {t.em}
                </span>
                <b>{t.title}</b>
                <small>{t.sub}</small>
              </button>
            ))}
          </div>

          {type === 'dine_in' && (
            <div className={s.typeBody}>
              {table ? (
                <div className={s.tableOk}>
                  {table.number ? (
                    <span className={s.tableNum}>{table.number}</span>
                  ) : (
                    <span aria-hidden="true">🪑</span>
                  )}
                  <span>
                    {table.number ? `طاولة رقم ${table.number}` : 'طاولتك محفوظة'}
                    <br />
                    <small>✓ طاولتك محفوظة</small>
                  </span>
                </div>
              ) : (
                <TablePicker invalid={Boolean(errors.table)} />
              )}
              <div className={s.field}>
                <label htmlFor="co-name0">
                  اسمك <small>(اختياري)</small>
                </label>
                <input
                  id="co-name0"
                  value={name}
                  onChange={(e) => (setName(e.target.value), clear('name'))}
                  placeholder="عشان القرصون يناديك"
                  autoComplete="given-name"
                  maxLength={60}
                  aria-invalid={errors.name ? 'true' : undefined}
                />
                {errors.name && <span className={s.err}>{errors.name}</span>}
              </div>
            </div>
          )}

          {type !== 'dine_in' && (
            <div className={s.typeBody}>
              <div className={s.field}>
                <label htmlFor="co-name">الاسم</label>
                <input
                  id="co-name"
                  value={name}
                  onChange={(e) => (setName(e.target.value), clear('name'))}
                  placeholder="مثلاً: أبو محمد"
                  autoComplete="name"
                  maxLength={60}
                  aria-invalid={errors.name ? 'true' : undefined}
                  aria-describedby={errors.name ? 'co-name-err' : undefined}
                />
                {errors.name && (
                  <span id="co-name-err" className={s.err}>
                    {errors.name}
                  </span>
                )}
              </div>
              <div className={s.field}>
                <label htmlFor="co-phone">رقم الجوال</label>
                <input
                  id="co-phone"
                  className={s.ltr}
                  value={phone}
                  onChange={(e) => (setPhone(e.target.value), clear('phone'))}
                  onBlur={() => phone && !isLocalMobile(phone) && setErrors((x) => ({ ...x, phone: ERR.phone }))}
                  inputMode="tel"
                  type="tel"
                  dir="ltr"
                  placeholder="059xxxxxxx"
                  autoComplete="tel-national"
                  maxLength={16}
                  aria-invalid={errors.phone ? 'true' : undefined}
                  aria-describedby={errors.phone ? 'co-phone-err' : undefined}
                />
                {errors.phone && (
                  <span id="co-phone-err" className={s.err}>
                    {errors.phone}
                  </span>
                )}
              </div>

              {type === 'pickup' ? (
                <div className={s.field}>
                  <span className={s.fieldLabel} id="co-time-label">
                    وقت الاستلام
                  </span>
                  <div className={s.chips} role="group" aria-labelledby="co-time-label">
                    {PICKUP_CHIPS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={s.chip}
                        aria-pressed={pickup === c.id}
                        onClick={() => (setPickup(c.id), clear('time'))}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  {pickup === 'custom' && (
                    <input
                      type="time"
                      aria-label="وقت الاستلام"
                      className={s.ltr}
                      value={customTime}
                      onChange={(e) => (setCustomTime(e.target.value), clear('time'))}
                      aria-invalid={errors.time ? 'true' : undefined}
                    />
                  )}
                  {errors.time && <span className={s.err}>{errors.time}</span>}
                </div>
              ) : (
                <p className={s.info}>
                  <span aria-hidden="true">💡</span>
                  <span>
                    بتدفع هلأ، وإحنا <b>ما بنبلّش التحضير إلا لما توصل</b> وتكبس «وصلت» من شاشة التتبّع (أو تمسح QR
                    الطاولة). هيك أكلك بيوصلك سخن.
                  </span>
                </p>
              )}
            </div>
          )}
        </section>

        <section className={s.card}>
          <h2>
            ملاحظة للمطبخ <small>اختياري</small>
          </h2>
          <div className={s.field}>
            <textarea
              aria-label="ملاحظة للمطبخ"
              rows={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثلاً: كل الساندويشات بدون بصل"
            />
          </div>
        </section>

        {errors.form && (
          <p className={s.alert} role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{errors.form}</span>
          </p>
        )}

        <aside className={cn(s.card, s.side)}>
          <h2>
            طلبك
            <small>
              <Link href="/cart" className={s.editLink}>
                تعديل
              </Link>
            </small>
          </h2>
          <SummaryLines lines={summary} />
          <div className={s.totals}>
            <div className={s.total}>
              <span>المجموع</span>
              <b>{formatPrice(total)}</b>
            </div>
          </div>
          <p className={s.hint}>الدفع بالتحويل (بنك فلسطين أو PalPay) بالخطوة الجاية.</p>
        </aside>
      </main>

      <footer className={s.foot}>
        <div className={s.footIn}>
          <span className={s.sum}>
            <small>المجموع</small>
            <b>{formatPrice(total)}</b>
          </span>
          <button
            type="button"
            className={cn(s.btn, s.primary)}
            onClick={submit}
            disabled={submitting}
            aria-busy={submitting}
          >
            {submitting ? 'لحظة، بنبعت طلبك…' : 'كمّل للدفع ‹'}
          </button>
        </div>
      </footer>
    </OrderShell>
  )
}
