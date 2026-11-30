'use client'

import type { MenuItem } from '@baladna/shared'
import { cn } from '@/lib/cn'
import { RESTAURANT } from '@/lib/restaurant'
import {
  CAKE,
  CRISPY,
  DRINK_FILL_DEFAULT,
  DRINK_FILLS,
  ITEM_TAGS,
  KILO_BADGE,
  KILO_ITEMS,
  SAUCES,
} from '../menu.extras.data'
import { MenuIcon } from '../MenuIcon'
import s from '../menu.module.css'
import { AddButton, Hit, isChoiceList, ItemVisual, itemBlurb, itemIcon, minPrice, Price, Seg, useVariantPick } from './parts'
import { MenuLine } from './Shawarma'
import type { CategoryBodyProps, MenuActions } from './types'

type CardProps = { item: MenuItem; actions: MenuActions }

/** ② شاورما ضاني: dark band, the kilo card in orange. */
export function LambBody({ items, actions, meta }: CategoryBodyProps) {
  return (
    <div className={s.lambRow}>
      {items.map((item) => {
        const kilo = KILO_ITEMS.has(item.nameAr)
        return (
          <article key={item.id} className={cn(s.card, s.lc, kilo && s.kilo)}>
            <span className={s.ic}>
              <ItemVisual item={item} icon={itemIcon(item, meta.icon)} />
            </span>
            <h3>
              <Hit item={item} actions={actions} />
            </h3>
            <div className={s.row}>
              <Price value={minPrice(item)} />
              <AddButton item={item} actions={actions} light={kilo} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** ③ الساندويتشات, and the default for any category without its own renderer: icon cards. */
export function IconCardsBody({ items, actions, meta }: CategoryBodyProps) {
  return (
    <div className={s.sandGrid}>
      {items.map((item) => (
        <article key={item.id} className={cn(s.card, s.sc)}>
          <div className={s.ic}>
            <ItemVisual item={item} icon={itemIcon(item, meta.icon)} />
          </div>
          <h3>
            <Hit item={item} actions={actions} />
          </h3>
          <div className={s.row}>
            <Price value={minPrice(item)} />
            <AddButton item={item} actions={actions} small />
          </div>
        </article>
      ))}
    </div>
  )
}

/** ④ كرسبي: striped meal boxes with the piece count on the lid. */
export function CrispyBody({ items, actions }: CategoryBodyProps) {
  const sorted = [...items].sort((a, b) => Number(b.nameAr === CRISPY.lead) - Number(a.nameAr === CRISPY.lead))
  return (
    <div className={s.boxRow}>
      {sorted.map((item) => {
        const pieces = CRISPY.pieces[item.nameAr]
        const tag = ITEM_TAGS[item.nameAr]
        return (
          <article key={item.id} className={cn(s.card, s.box)}>
            <div className={s.lid}>
              {pieces != null && (
                <span className={s.pcs}>
                  {pieces} <small>{CRISPY.piecesLabel}</small>
                </span>
              )}
            </div>
            {tag && <span className={s.tag}>{tag}</span>}
            <h3>
              <Hit item={item} actions={actions} />
            </h3>
            <span className={s.q}>{itemBlurb(item) ?? CRISPY.contentsNote}</span>
            <div className={s.row}>
              <Price value={minPrice(item)} />
              <AddButton item={item} actions={actions} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** ⑤ الوجبات: wide cards with a plate. */
export function MealsBody({ items, actions }: CategoryBodyProps) {
  return (
    <div className={s.mealGrid}>
      {items.map((item) => {
        const desc = itemBlurb(item)
        return (
          <article key={item.id} className={cn(s.card, s.mc)}>
            <div className={s.plate}>
              <MenuIcon name="plate" />
            </div>
            <div>
              <h3>
                <Hit item={item} actions={actions} />
              </h3>
              {desc && <p>{desc}</p>}
            </div>
            <div className={s.side}>
              <Price value={minPrice(item)} />
              <AddButton item={item} actions={actions} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** ⑦ المشاوي: glassy cards on charcoal, «1 كيلو» badge, description as skewer pills. */
export function GrillsBody({ items, actions }: CategoryBodyProps) {
  return (
    <div className={s.grRow}>
      {items.map((item) => {
        const desc = itemBlurb(item)
        const parts = item.description?.split('،').map((p) => p.trim())
        return (
          <article key={item.id} className={cn(s.card, s.gc)}>
            {KILO_ITEMS.has(item.nameAr) && <span className={s.kg}>{KILO_BADGE}</span>}
            <h3>
              <Hit item={item} actions={actions} />
            </h3>
            {parts && parts.length > 1 ? (
              <div className={s.skewers}>
                {parts.map((p) => (
                  <span key={p}>{p}</span>
                ))}
              </div>
            ) : (
              desc && <p>{desc}</p>
            )}
            <div className={s.row}>
              <Price value={minPrice(item)} />
              <AddButton item={item} actions={actions} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

const EMBERS = Array.from({ length: 14 }, (_, i) => ({
  left: `${5 + i * 7}%`,
  delay: `${((i * 0.37) % 3.6).toFixed(2)}s`,
}))

/** Rising embers behind the grills section. Hidden with reduced motion. */
export function Embers() {
  return (
    <div className={s.embers} aria-hidden="true">
      {EMBERS.map((e) => (
        <i key={e.left} style={{ left: e.left, animationDelay: e.delay }} />
      ))}
    </div>
  )
}

/** ⑧ البيتزا: size picker right on the card. */
export function PizzaBody({ items, actions }: CategoryBodyProps) {
  return (
    <div className={s.pzRow}>
      {items.map((item) => (
        <PizzaCard key={item.id} item={item} actions={actions} />
      ))}
    </div>
  )
}

const TOPPINGS = [0, 1, 2, 3, 4].map((k) => ({ top: `${28 + ((k * 37) % 50)}%`, left: `${22 + ((k * 53) % 56)}%` }))

function PizzaCard({ item, actions }: CardProps) {
  const { variant, setId } = useVariantPick(item)
  return (
    <article className={cn(s.card, s.pz)}>
      <div className={s.pie} aria-hidden="true">
        {TOPPINGS.map((t) => (
          <i key={t.top + t.left} style={t} />
        ))}
      </div>
      <div>
        <h3>
          <Hit item={item} actions={actions} variantId={variant.id} />
        </h3>
        <div className={s.row}>
          {item.variants.length > 1 && <Seg item={item} value={variant.id} onChange={setId} />}
          <Price value={variant.price} />
          <AddButton item={item} actions={actions} variant={variant} />
        </div>
      </div>
    </article>
  )
}

/** ⑨ السلطات والصوصات: compact list, sauces as pills. */
export function SaladsBody({ items, actions }: CategoryBodyProps) {
  const salads = items.filter((i) => !SAUCES.has(i.nameAr))
  const sauces = items.filter((i) => SAUCES.has(i.nameAr))
  return (
    <>
      {salads.length > 0 && (
        <div className={s.sal}>
          {salads.map((item) => (
            <MenuLine key={item.id} item={item} actions={actions} capsule={false} />
          ))}
        </div>
      )}
      {sauces.length > 0 && (
        <div className={s.salSub}>
          {sauces.map((item) => (
            <span key={item.id} className={s.sauce}>
              {item.nameAr} · <Price value={minPrice(item)} />
              <AddButton item={item} actions={actions} />
            </span>
          ))}
        </div>
      )}
    </>
  )
}

/** ⑩ كيك بلدنا: size picker or flavours on the card, and the order-a-day-ahead note. */
export function CakeBody({ items, actions }: CategoryBodyProps) {
  return (
    <>
      <div className={s.cakeRow}>
        {items.map((item) => (
          <CakeCard key={item.id} item={item} actions={actions} />
        ))}
      </div>
      <p className={s.orderNote}>
        {CAKE.orderNote}{' '}
        <a href={RESTAURANT.whatsappHref} target="_blank" rel="noopener noreferrer">
          {CAKE.orderLink}
        </a>
      </p>
    </>
  )
}

function CakeCard({ item, actions }: CardProps) {
  const { variant, setId } = useVariantPick(item)
  const flavours = isChoiceList(item)
  return (
    <article className={cn(s.card, s.ck)}>
      <div className={s.ic}>
        <MenuIcon name={CAKE.boxIcon[item.nameAr] ?? 'cake'} />
      </div>
      <h3>
        <Hit item={item} actions={actions} variantId={flavours ? undefined : variant.id} />
      </h3>
      {flavours ? (
        <div className={s.flavors}>
          {item.variants.map((v) => (
            <span key={v.id}>{v.label}</span>
          ))}
        </div>
      ) : (
        item.variants.length > 1 && <Seg item={item} value={variant.id} onChange={setId} />
      )}
      <div className={s.row}>
        <Price value={variant.price} />
        {/* Flavours are chosen in the sheet, so "+" opens it there. */}
        <AddButton item={item} actions={actions} variant={flavours ? undefined : variant} />
      </div>
    </article>
  )
}

/** ⑪ المشروبات: drawn cups filled with the drink's colour. */
export function DrinksBody({ items, actions }: CategoryBodyProps) {
  return (
    <div className={s.cups}>
      {items.map((item) => (
        <article key={item.id} className={cn(s.card, s.cup)}>
          <div className={s.glass} aria-hidden="true">
            <div className={s.fill} style={{ background: DRINK_FILLS[item.nameAr] ?? DRINK_FILL_DEFAULT }} />
            <svg viewBox="0 0 64 84" fill="none" stroke="#3A241C" strokeWidth="3" strokeLinejoin="round">
              <path d="M6 20h52l-6 60H12z" />
              <path d="M40 20l8-16" />
            </svg>
          </div>
          <h3>
            <Hit item={item} actions={actions} />
          </h3>
          <Price value={minPrice(item)} />
          <AddButton item={item} actions={actions} small />
        </article>
      ))}
    </div>
  )
}
