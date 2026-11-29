'use client'

import type { PaymentAccount, PaymentMethod, PaymentSettings } from '@baladna/shared'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ButtonLink } from '@/components/ui/ButtonLink'
import { api, ApiRequestError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatPrice } from '@/lib/price'
import { formatBytes, prepareReceiptImage, type PreparedImage } from './compressImage'
import { lastPaymentMethod, recentOrders, useHydrated } from './order.storage'
import {
  CopyButton,
  OrderShell,
  orderLinesToSummary,
  orderTypeSummary,
  PageMessage,
  styles as s,
  SummaryLines,
} from './parts'
import { useLiveOrder } from './useLiveOrder'

const METHOD_LOOK: Record<PaymentMethod, { letter: string; color: string; numberLabel: string }> = {
  bop: { letter: 'ب', color: 'var(--color-brown-700)', numberLabel: 'رقم الحساب' },
  palpay: { letter: 'P', color: 'var(--color-orange)', numberLabel: 'رقم المحفظة' },
}

const MAX_AUTO_RETRIES = 3

/** mm:ss left until `deadline`, ticking every second. */
function useCountdown(deadline: string | undefined) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!deadline) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [deadline])
  if (!deadline) return null
  return Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000))
}

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function PaymentView({ code }: { code: string }) {
  const hydrated = useHydrated()
  if (!hydrated) {
    return (
      <OrderShell title="الدفع" step={2} backHref="/track">
        {null}
      </OrderShell>
    )
  }
  return <Payment code={code} />
}

function Payment({ code }: { code: string }) {
  const router = useRouter()
  const saved = recentOrders.find(code)
  const { order, error, notFound } = useLiveOrder(code, saved?.token)
  const left = useCountdown(order?.paymentDeadline)

  const [settings, setSettings] = useState<PaymentSettings | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [method, setMethod] = useState<PaymentMethod>(() => lastPaymentMethod.get())
  const [image, setImage] = useState<PreparedImage | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [sender, setSender] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [senderError, setSenderError] = useState<string | null>(null)
  /** 'now' = transfer now; 'later' = dine-in "pay after eating" (when the restaurant allows it). */
  const [mode, setMode] = useState<'now' | 'later'>('now')
  const [refDigits, setRefDigits] = useState('')
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async (attempt: number): Promise<void> => {
      try {
        const data = await api.getPaymentSettings()
        if (!cancelled) setSettings(data)
      } catch (e) {
        if (cancelled) return
        if (attempt < 4) {
          await sleep(1500 * 2 ** attempt)
          return load(attempt + 1)
        }
        setSettingsError(e instanceof Error ? e.message : 'ما قدرنا نجيب أرقام الحسابات.')
      }
    }
    void load(0)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  // Already paid (or rejected → re-upload is allowed here). Anything past payment goes to tracking.
  const status = order?.status
  const leaveForTracking =
    status && status !== 'pending_payment' && status !== 'rejected' && status !== 'expired' && progress === null
  useEffect(() => {
    if (leaveForTracking) router.replace(`/order/${encodeURIComponent(code)}`)
  }, [code, leaveForTracking, router])

  const trackHref = `/order/${encodeURIComponent(code)}`

  if (notFound) {
    return (
      <OrderShell title="الدفع" step={2} backHref="/track">
        <PageMessage title="ما لقينا هالطلب" icon="🔎">
          <p className={s.hint}>تأكد من رقم الطلب، أو افتح «تتبّع طلبي».</p>
          <ButtonLink href="/track">تتبّع طلبي</ButtonLink>
        </PageMessage>
      </OrderShell>
    )
  }
  if (!order) {
    return (
      <OrderShell title="الدفع" step={2} backHref="/track">
        <PageMessage title={error ? 'ما قدرنا نفتح الطلب' : 'لحظة، بنجيب طلبك…'} icon={error ? '📶' : '⏳'}>
          {error && <p className={s.hint}>{error}</p>}
        </PageMessage>
      </OrderShell>
    )
  }

  const expired = order.status === 'expired' || (order.status === 'pending_payment' && left === 0)
  if (expired) {
    return (
      <OrderShell title="الدفع" step={2} backHref="/menu">
        <PageMessage title="انتهت مهلة الدفع" icon="⌛">
          <p className={s.hint}>
            ما وصلنا إيصال التحويل لطلب <b dir="ltr">{order.code}</b> بالوقت، فالطلب اتلغى. إذا حوّلت المبلغ فعلاً، اتصل
            بالمطعم ومعك صورة الإشعار.
          </p>
          <ButtonLink href="/menu">اطلب من جديد</ButtonLink>
        </PageMessage>
      </OrderShell>
    )
  }
  if (!saved) {
    return (
      <OrderShell title="الدفع" step={2} backHref={trackHref}>
        <PageMessage title="افتح الدفع من نفس الجوال" icon="📱">
          <p className={s.hint}>
            رفع الإيصال بيصير بس من الجهاز اللي طلبت منه، عشان ما حدا غيرك يقدر يتصرف بطلبك. بتقدر تتابع حالة الطلب من
            هون.
          </p>
          <ButtonLink href={trackHref}>تتبّع الطلب</ButtonLink>
        </PageMessage>
      </OrderShell>
    )
  }

  const account: PaymentAccount | undefined = settings?.methods.find((m) => m.method === method) ?? settings?.methods[0]
  const look = METHOD_LOOK[account?.method ?? method]
  const lowTime = left !== null && left < 5 * 60

  async function onFile(file: File | undefined) {
    if (!file) return
    setUploadError(null)
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setUploadError('لازم تكون صورة (سكرين شوت للإشعار).')
      return
    }
    // An empty or unreadable file (a cloud photo that isn't on the phone yet, a broken download)
    // would otherwise upload as nothing and the API answers "no receipt".
    let readable = file.size > 0
    if (readable) {
      try {
        await file.slice(0, 64).arrayBuffer()
      } catch {
        readable = false
      }
    }
    if (!readable) {
      if (fileInput.current) fileInput.current.value = ''
      setUploadError('ما قدرنا نقرأ هالصورة (فاضية أو مش محمّلة على الجهاز). افتحها بالمعرض أول، أو خذ سكرين شوت واختاره.')
      return
    }
    setPreparing(true)
    try {
      const prepared = await prepareReceiptImage(file)
      setImage(prepared)
      setPreviewUrl(URL.createObjectURL(prepared.blob))
    } finally {
      setPreparing(false)
    }
  }

  function change() {
    if (fileInput.current) fileInput.current.value = ''
    setImage(null)
    setPreviewUrl(null)
    setUploadError(null)
    fileInput.current?.click()
  }

  async function upload() {
    if (!image || busy.current || !saved) return
    const name = sender.trim()
    if (name && name.length < 2) {
      setSenderError('الاسم لازم يكون حرفين على الأقل')
      return
    }
    busy.current = true
    setUploadError(null)
    setProgress(0)
    lastPaymentMethod.set(method)
    const ctrl = new AbortController()
    abort.current = ctrl
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await api.uploadReceipt({
            code,
            token: saved.token,
            file: image.blob,
            fileName: image.name,
            paymentSender: name || undefined,
            paymentRef: refDigits.length === 4 ? refDigits : undefined,
            onProgress: (f) => setProgress(f),
            signal: ctrl.signal,
          })
          setProgress(1)
          router.replace(trackHref)
          return
        } catch (e) {
          const err = e instanceof ApiRequestError ? e : null
          if (err?.code === 'aborted') throw e
          if (err?.retryable && attempt < MAX_AUTO_RETRIES) {
            setUploadError(`الشبكة ضعيفة، بنعيد المحاولة (${attempt + 1}/${MAX_AUTO_RETRIES})…`)
            setProgress(0)
            await sleep(2000 * 2 ** attempt)
            continue
          }
          throw e
        }
      }
    } catch (e) {
      const err = e instanceof ApiRequestError ? e : null
      if (err?.code === 'invalid_status') {
        router.replace(trackHref)
        return
      }
      setUploadError(err?.message ?? 'ما قدرنا نرفع الصورة. جرّب كمان مرة.')
      setProgress(null)
    } finally {
      busy.current = false
      abort.current = null
    }
  }

  /** Sends the sender name (no photo), or chooses "pay after eating". */
  async function sendWithoutPhoto(kind: 'details' | 'later') {
    if (busy.current || !saved) return
    const name = sender.trim()
    if (kind === 'details' && name.length < 2) {
      setSenderError('اكتب اسم صاحب الحساب اللي حوّل منه')
      return
    }
    busy.current = true
    setSending(true)
    setUploadError(null)
    if (kind === 'details') lastPaymentMethod.set(method)
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          if (kind === 'later') await api.choosePayLater(code, saved.token)
          else
            await api.submitPaymentDetails(code, saved.token, {
              paymentSender: name,
              paymentRef: refDigits.length === 4 ? refDigits : undefined,
            })
          router.replace(trackHref)
          return
        } catch (e) {
          const err = e instanceof ApiRequestError ? e : null
          if (err?.retryable && attempt < MAX_AUTO_RETRIES) {
            setUploadError(`الشبكة ضعيفة، بنعيد المحاولة (${attempt + 1}/${MAX_AUTO_RETRIES})…`)
            await sleep(2000 * 2 ** attempt)
            continue
          }
          throw e
        }
      }
    } catch (e) {
      const err = e instanceof ApiRequestError ? e : null
      if (err?.code === 'invalid_status') {
        router.replace(trackHref)
        return
      }
      if (err?.code === 'pay_later_disabled') setMode('now')
      setUploadError(err?.message ?? 'ما زبط الإرسال. جرّب كمان مرة.')
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  const canPayLater = order.type === 'dine_in' && !!settings?.payLaterEnabled
  const later = canPayLater && mode === 'later'
  const uploading = progress !== null
  const summary = orderLinesToSummary(order.items)

  return (
    <OrderShell title="الدفع" step={2} backHref={trackHref}>
      <main className={s.page}>
        <div className={s.deadline}>
          <span className={s.code}>
            رقم طلبك<b>{order.code}</b>
          </span>
          {order.status === 'pending_payment' && left !== null && (
            <span className={cn(s.clock, lowTime && s.clockLow)} role="timer" aria-label="الوقت الباقي للدفع">
              <small>ادفع خلال</small>
              <b>{mmss(left)}</b>
            </span>
          )}
        </div>

        {order.status === 'rejected' && (
          <div className={s.rejectBox} role="alert">
            <b>❌ الدفع ما تأكد</b>
            {order.rejectReason && <span>السبب من الكاشير: «{order.rejectReason}»</span>}
            <span>تأكد من التحويل وارفع صورة الإشعار الصحيح.</span>
          </div>
        )}

        {canPayLater && (
          <section className={s.card}>
            <h2>كيف بدك تدفع؟</h2>
            <div className={s.methods} role="radiogroup" aria-label="وقت الدفع">
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'now'}
                className={s.method}
                onClick={() => {
                  setMode('now')
                  setUploadError(null)
                }}
              >
                <i style={{ background: 'var(--color-brown-700)' }} aria-hidden="true">
                  ₪
                </i>
                بحوّل هلأ
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'later'}
                className={s.method}
                onClick={() => {
                  setMode('later')
                  setUploadError(null)
                }}
              >
                <i style={{ background: 'var(--color-orange)' }} aria-hidden="true">
                  🍽
                </i>
                بدفع بعد الأكل
              </button>
            </div>
            {later && (
              <p className={s.info}>
                <span aria-hidden="true">🧾</span>
                <span>طلبك بيروح للكاشير يأكده وبعدين للمطبخ. بعد ما تخلص أكل، ادفع للكاشير كاش أو تحويل.</span>
              </p>
            )}
            {later && uploadError && (
              <p className={s.alert} role="alert">
                <span aria-hidden="true">⚠️</span>
                <span>{uploadError}</span>
              </p>
            )}
          </section>
        )}

        <section className={s.card} hidden={later}>
          <h2>1. اختار وين بدك تحوّل</h2>
          {settingsError ? (
            <p className={s.alert} role="alert">
              <span aria-hidden="true">📶</span>
              <span>{settingsError}</span>
            </p>
          ) : !settings ? (
            <p className={s.hint}>لحظة، بنجيب أرقام الحسابات…</p>
          ) : (
            <div className={s.methods} role="radiogroup" aria-label="طريقة الدفع">
              {settings.methods.map((m) => (
                <button
                  key={m.method}
                  type="button"
                  role="radio"
                  aria-checked={account?.method === m.method}
                  className={s.method}
                  onClick={() => setMethod(m.method)}
                >
                  <i style={{ background: METHOD_LOOK[m.method].color }} aria-hidden="true">
                    {METHOD_LOOK[m.method].letter}
                  </i>
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={s.card} hidden={later}>
          <h2>2. حوّل المبلغ على هالحساب</h2>
          <div className={s.acct}>
            <div className={s.copyRow}>
              <div>
                <small>
                  {look.numberLabel}
                  {account ? ` · ${account.label}` : ''}
                </small>
                <b className={s.num}>{account?.accountNumber ?? '…'}</b>
              </div>
              {account && <CopyButton text={account.accountNumber} />}
            </div>
            <div className={s.copyRow}>
              <div>
                <small>اسم صاحب الحساب</small>
                <b>{account?.accountHolder ?? '…'}</b>
              </div>
            </div>
            <div className={s.copyRow}>
              <div>
                <small>المبلغ بالضبط</small>
                <b className={s.money}>{formatPrice(order.total)}</b>
              </div>
              <CopyButton text={String(order.total)} />
            </div>
          </div>
          <ol className={s.howto}>
            <li>افتح تطبيق البنك عندك وحوّل المبلغ</li>
            <li>خد سكرين شوت لإشعار التحويل</li>
            <li>ارجع هون وارفع الصورة</li>
          </ol>
        </section>

        <section className={s.card} hidden={later}>
          <h2>3. ارفع صورة الإشعار، أو اكتب اسم المحوِّل</h2>
          <p className={s.hint}>واحد منهم بيكفي، والاتنين مع بعض أحسن.</p>
          <label className={s.drop} hidden={!!image}>
            <span aria-hidden="true" style={{ fontSize: 34 }}>
              🧾
            </span>
            <b>{preparing ? 'لحظة، بنجهّز الصورة…' : 'اكبس وارفع سكرين شوت الإشعار'}</b>
            <small>اختياري · صورة من الجوال · JPG أو PNG</small>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="صورة إشعار التحويل"
              disabled={uploading || preparing}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          {image && (
            <div className={s.preview}>
              <span className={s.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                {previewUrl ? <img alt="صورة الإشعار" src={previewUrl} /> : '🧾'}
              </span>
              <div>
                <b>✓ تم اختيار الصورة</b>
                <small>
                  {image.name} · {formatBytes(image.blob.size)}
                  {image.blob.size < image.originalSize ? ` (كانت ${formatBytes(image.originalSize)})` : ''}
                </small>
              </div>
              <button type="button" className={cn(s.btn, s.ghost, s.small)} onClick={change} disabled={uploading}>
                تغيير
              </button>
            </div>
          )}
          {uploading && (
            <div className={s.field}>
              <div
                className={s.progress}
                role="progressbar"
                aria-label="رفع الصورة"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((progress ?? 0) * 100)}
              >
                <i style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
              </div>
              <span className={s.hint}>بنرفع الصورة… {Math.round((progress ?? 0) * 100)}٪</span>
            </div>
          )}
          {uploadError && !later && (
            <p className={s.alert} role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{uploadError}</span>
            </p>
          )}
          <div className={s.field}>
            <label htmlFor="pay-sender">
              اسم المحوِّل <small>(اسم صاحب الحساب اللي حوّل، حتى لو حدا تاني)</small>
            </label>
            <input
              id="pay-sender"
              value={sender}
              maxLength={60}
              onChange={(e) => (setSender(e.target.value), setSenderError(null))}
              placeholder={image ? 'اختياري' : 'مثلاً: محمد أحمد'}
              autoComplete="name"
              aria-invalid={senderError ? 'true' : undefined}
            />
            {senderError && <span className={s.err}>{senderError}</span>}
          </div>
          <div className={s.field}>
            <label htmlFor="pay-ref">
              آخر 4 أرقام من رقم العملية <small>(اختياري)</small>
            </label>
            <input
              id="pay-ref"
              value={refDigits}
              inputMode="numeric"
              maxLength={4}
              dir="ltr"
              placeholder="····"
              onChange={(e) => setRefDigits(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </div>
          <p className={s.info}>
            <span aria-hidden="true">🔒</span>
            <span>
              الإشعار بيوصل للكاشير بس، مربوط برقم طلبك <b dir="ltr">{order.code}</b>. مش لازم تبعته على واتساب.
            </span>
          </p>
        </section>

        <aside className={cn(s.card, s.side)}>
          <h2>ملخص الطلب</h2>
          <SummaryLines lines={summary} />
          <div className={s.totals}>
            <div>
              <span>نوع الطلب</span>
              <span>{orderTypeSummary(order)}</span>
            </div>
            <div className={s.total}>
              <span>المجموع</span>
              <b>{formatPrice(order.total)}</b>
            </div>
          </div>
        </aside>
      </main>

      <footer className={s.foot}>
        <div className={s.footIn}>
          <span className={s.sum}>
            <small>المجموع</small>
            <b>{formatPrice(order.total)}</b>
          </span>
          {later ? (
            <button
              type="button"
              className={cn(s.btn, s.primary)}
              disabled={sending}
              aria-busy={sending}
              onClick={() => void sendWithoutPhoto('later')}
            >
              {sending ? 'بنبعت الطلب…' : 'ابعت الطلب للكاشير ‹'}
            </button>
          ) : (
            <button
              type="button"
              className={cn(s.btn, s.primary)}
              disabled={(!image && sender.trim().length < 2) || uploading || preparing || sending}
              aria-busy={uploading || sending}
              onClick={() => (image ? void upload() : void sendWithoutPhoto('details'))}
            >
              {uploading
                ? 'بنرفع الإيصال…'
                : sending
                  ? 'بنبعت…'
                  : uploadError && image
                    ? 'جرّب الرفع كمان مرة ‹'
                    : 'أرسلت الإشعار ‹'}
            </button>
          )}
        </div>
      </footer>
    </OrderShell>
  )
}
