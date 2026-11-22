import type { ItemAddon } from '@baladna/shared'
import type { IconName } from './MenuIcon'

/*
 * Presentation data the shared menu types don't carry (yet). Keyed by category id or by the item's
 * Arabic name as printed, so it keeps working when the API replaces docs/menu-data.json. An item
 * missing from these tables still renders, just without the extra.
 * TODO(api): move what the restaurant edits (groups, tags, piece counts) into the DB.
 */

/** Short tags shown next to an item (e.g. "الأكثر طلباً"). */
export const ITEM_TAGS: Record<string, string> = {
  'فرشوحة شاورما': 'الأكثر طلباً',
  'وجبة كرسبي عائلي': 'للعيلة',
}

/** Blurbs for items that have no description in the menu. */
export const ITEM_BLURBS: Record<string, string> = {
  'صاروخ شاورما': 'أطول ساندويش شاورما عنا، للجوعانين جد.',
  'كيلو مشاوي مشكل': 'تشكيلة مشاوي على الفحم.',
}

/** Line icon per item; falls back to the category's icon. */
export const ITEM_ICONS: Record<string, IconName> = {
  'بيتا شاورما ضاني': 'shawarma',
  'فرشوحة ضاني': 'wrap',
  'فرشوحة دبل ضاني': 'wrap',
  'كيلو شاورما ضاني': 'lamb',
  'تشكين بيتزا': 'pizza',
  'برجر دجاج (كرسبي)': 'crispy',
  زنجر: 'crispy',
  'تشكن فاهيتا': 'wrap',
  'فطيرة ذهبية': 'pie',
  'فطيرة مسحب بالجبنة': 'pie',
  'تشكن رول ذهبي': 'roll',
}

/* ---------- ① الشاورما ---------- */
export const SHAWARMA = {
  /** The orange "star" card. */
  star: { name: 'صاروخ شاورما', badge: '⭐ نجم بلدنا', sticker: 'الأطول!' },
  /** Printed-menu groups, in order. Items not listed land in `otherGroup`. */
  groups: [
    {
      title: 'ساندويشات',
      items: ['بيتا شاورما', 'فرشوحة شاورما', 'فينو شاورما', 'فرشوحة دبل', 'فرشوحة دبل لحمة', 'فرشوحة دبل الدبل'],
    },
    {
      title: 'سوري وصفيحة',
      items: ['سوري عادي', 'صفيحة عادي', 'سوري جبنة وزيتون', 'صفيحة جبنة وزيتون', 'شاورما نابلسي'],
    },
    { title: 'وجبات كبيرة', items: ['وجبة شاورما لشخص', 'جامبو بلدنا', 'عربي بلدنا (أساور)'] },
    { title: 'بالكيلو', items: ['كيلو شاورما'] },
  ],
  otherGroup: 'أصناف ثانية',
}

/* ---------- ② شاورما ضاني / ⑦ المشاوي ---------- */
/** Items sold by the kilo: the orange card in ضاني, the «1 كيلو» badge in المشاوي. */
export const KILO_ITEMS = new Set(['كيلو شاورما ضاني', 'كيلو مشاوي مشكل', 'كيلو مشاوي'])
export const KILO_BADGE = '1 كيلو'

/* ---------- ④ كرسبي ---------- */
export const CRISPY = {
  pieces: {
    'وجبة كريسبيانو': 3,
    'وجبة زنجر': 6,
    'أصابع كرسبي': 6,
    'دبوس كرسبي': 4,
    'وجبة كرسبي عائلي': 8,
  } as Record<string, number>,
  /** Shown first and full width on phones. */
  lead: 'وجبة كرسبي عائلي',
  piecesLabel: 'قطع',
  contentsNote: 'شو جوا الوجبة؟ (بانتظار المطعم)',
}

/* ---------- ⑥ الشرقي ---------- */
export type SharqiGroup = { tab: string; dish: IconName; items: string[]; note?: string }
export const SHARQI_GROUPS: SharqiGroup[] = [
  { tab: 'دجاج', dish: 'plate', items: ['أرز مع دجاج', 'فتة مع دجاج', 'مسخن فلسطيني'] },
  {
    tab: 'لحوم',
    dish: 'plate',
    note: '📞 الطلب على التوصية: احجز قبل بيوم',
    items: ['أرز مع لحمة عجل', 'فتة مع لحمة عجل', 'منسف بلحمة عجل', 'منسف بلحمة ضاني'],
  },
  { tab: 'فخارات', dish: 'pot', items: ['فخارة مع دجاجة وخضار', 'فخارة مع لحمة عجل وخضار', 'وجبة كفتة لشخص واحد'] },
]

/* ---------- ⑨ السلطات والصوصات ---------- */
/** Items of the salads category shown as small sauce pills instead of list lines. */
export const SAUCES = new Set(['صوص ثومية', 'صوص بيكانتي'])

/* ---------- ⑩ كيك بلدنا ---------- */
export const CAKE = {
  boxIcon: { 'علبة حلويات': 'box' } as Record<string, IconName>,
  orderNote: '🎂 بدك كيكة لمناسبة؟ اطلبها قبل بيوم',
  orderLink: 'على واتساب',
}

/* ---------- ⑪ المشروبات ---------- */
export const DRINK_FILLS: Record<string, string> = {
  'عصير مانجا': '#F7B26A',
  'ليمون بالنعنع': '#E6E2B0',
  'عصير موسمي': '#F07A52',
  'مشروب غازي': '#5E2F1B',
}
export const DRINK_FILL_DEFAULT = '#F07A52'

/*
 * SAMPLE DATA, for the design only: the printed menu lists no add-ons. The item sheet offers these
 * per category when the API returns none for the item. Replace with real add-ons from the restaurant.
 */
const sample = (cat: string, list: Array<[string, number]>): ItemAddon[] =>
  list.map(([name, price], i) => ({ id: `sample-${cat}-${i}`, name, price }))
const SIDES: Array<[string, number]> = [
  ['خبز زيادة', 2],
  ['سلطة خضراء', 12],
]
export const SAMPLE_ADDONS: Record<string, ItemAddon[]> = {
  shawarma: sample('shawarma', [
    ['ثومية زيادة', 2],
    ['جبنة', 3],
    ['بطاطا جوا الساندويش', 3],
  ]),
  shawarma_lamb: sample('lamb', [
    ['ثومية زيادة', 2],
    ['بطاطا جوا الساندويش', 3],
  ]),
  sandwiches: sample('sandwiches', [
    ['بطاطا زيادة', 5],
    ['صوص ثومية', 5],
  ]),
  crispy: sample('crispy', [
    ['صوص زيادة', 3],
    ['بطاطا زيادة', 5],
  ]),
  meals: sample('meals', SIDES),
  sharqi: sample('sharqi', SIDES),
  grills: sample('grills', SIDES),
  pizza: sample('pizza', [['جبنة زيادة', 5]]),
}
