/**
 * "Added!" feedback: a small orange dot flies from the tapped "+" to the cart (the floating cart
 * bar, or the navbar cart button when that is the one on screen), then the target gives a little
 * bump. Skipped (no dot) when the user prefers reduced motion; the count badge still pops.
 */

const TARGETS = '[data-cart-target]'

function visibleTarget(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(TARGETS)]
  // Prefer the floating bar (always on screen once mounted); then anything inside the viewport.
  const bar = all.find((el) => el.dataset.cartTarget === 'bar')
  if (bar) return bar
  return (
    all.find((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight
    }) ?? null
  )
}

/** The bar slides in on the first add: measure where it lands, not where it starts. */
async function settled(el: HTMLElement) {
  const moving = el.closest('a')?.getAnimations() ?? []
  await Promise.all(moving.map((x) => x.finished.catch(() => undefined)))
}

function bump(el: HTMLElement) {
  el.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }],
    { duration: 420, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
  )
}

export function flyToCart(from: Element | null | undefined) {
  if (typeof window === 'undefined' || !from) return
  flyFromRect(from.getBoundingClientRect())
}

/** Same, from a box measured earlier (e.g. a button inside a sheet that is closing). */
export function flyFromRect(a: DOMRect) {
  if (typeof window === 'undefined') return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Wait two frames: on the first add the cart bar only mounts now.
  requestAnimationFrame(() =>
    requestAnimationFrame(async () => {
      const target = visibleTarget()
      if (!target) return
      if (reduced) return bump(target)
      await settled(target)

      const b = target.getBoundingClientRect()
      const size = 22
      const x0 = a.left + a.width / 2 - size / 2
      const y0 = a.top + a.height / 2 - size / 2
      const dx = b.left + b.width / 2 - size / 2 - x0
      const dy = b.top + b.height / 2 - size / 2 - y0

      const dot = document.createElement('span')
      dot.setAttribute('aria-hidden', 'true')
      dot.textContent = '+1'
      Object.assign(dot.style, {
        position: 'fixed',
        left: `${x0}px`,
        top: `${y0}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '999px',
        background: 'var(--color-orange, #ea5b2f)',
        color: '#fff',
        font: '800 11px/22px var(--font-body, sans-serif)',
        textAlign: 'center',
        boxShadow: '0 6px 16px rgba(234, 91, 47, 0.45)',
        zIndex: '1000',
        pointerEvents: 'none',
      } satisfies Partial<CSSStyleDeclaration>)
      document.body.appendChild(dot)

      // An arc: up a little first, then down into the cart.
      const lift = Math.min(-60, dy * 0.25 - 60)
      const anim = dot.animate(
        [
          { transform: 'translate(0, 0) scale(1.2)', opacity: 1 },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(1)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0.6 },
        ],
        { duration: 620, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
      )
      const done = () => {
        dot.remove()
        bump(target)
      }
      anim.onfinish = done
      anim.oncancel = done
    }),
  )
}
