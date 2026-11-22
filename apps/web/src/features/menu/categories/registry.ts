import type { ComponentType } from 'react'
import {
  CakeBody,
  CrispyBody,
  DrinksBody,
  Embers,
  GrillsBody,
  IconCardsBody,
  LambBody,
  MealsBody,
  PizzaBody,
  SaladsBody,
} from './Cards'
import { SharqiBody } from './Sharqi'
import { ShawarmaBody } from './Shawarma'
import type { CategoryBodyProps, SectionTone } from './types'

export type CategoryRenderer = {
  Body: ComponentType<CategoryBodyProps>
  tone: SectionTone
  /** Decoration drawn behind the section content (e.g. embers). */
  Decor?: ComponentType
}

/** The one place that maps a category id (from `GET /menu`) to its look. */
const RENDERERS: Record<string, CategoryRenderer> = {
  shawarma: { Body: ShawarmaBody, tone: 'plain' },
  shawarma_lamb: { Body: LambBody, tone: 'lamb' },
  sandwiches: { Body: IconCardsBody, tone: 'plain' },
  crispy: { Body: CrispyBody, tone: 'crispy' },
  meals: { Body: MealsBody, tone: 'plain' },
  sharqi: { Body: SharqiBody, tone: 'sharqi' },
  grills: { Body: GrillsBody, tone: 'grills', Decor: Embers },
  pizza: { Body: PizzaBody, tone: 'plain' },
  salads: { Body: SaladsBody, tone: 'salads' },
  cake: { Body: CakeBody, tone: 'cake' },
  drinks: { Body: DrinksBody, tone: 'plain' },
}

/** A category the API adds later gets plain icon cards until it has its own renderer. */
export const DEFAULT_RENDERER: CategoryRenderer = { Body: IconCardsBody, tone: 'plain' }

export const rendererFor = (categoryId: string): CategoryRenderer => RENDERERS[categoryId] ?? DEFAULT_RENDERER
