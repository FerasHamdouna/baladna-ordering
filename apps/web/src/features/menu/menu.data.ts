import type { IconName } from './MenuIcon'

/** Menu page copy. Moves to settings once the admin panel exists. */
export const MENU_COPY = {
  label: 'منيو بلدنا',
  title: 'شو بتحب تاكل اليوم؟',
  intro: 'اختار صنفك، وإحنا بنجهّزه سخن. الأسعار بالشيكل.',
  searchLabel: 'دوّر على صنف',
  searchPlaceholder: 'دوّر على صنف… (شاورما، زنجر، منسف)',
  searchEmpty: (q: string) => `ما لقينا «${q}» بالمنيو. جرّب اسم ثاني، أو امسح البحث وتصفّح الأقسام.`,
  searchClear: 'امسح البحث',
  tabsLabel: 'أقسام المنيو',
  descFallback: 'وصف الصنف بيضيفه المطعم من لوحة الإدارة.',
  photoNote: 'صورة الصنف',
}

export type StickerTone = 'peach' | 'white' | 'orange'

/** Section look that does not come from the API: tab label, icon, subtitle and sticker. */
export type CategoryMeta = {
  /** Section title; defaults to the API's `nameAr`. */
  title?: string
  /** Short label on the sticky tab; defaults to `nameAr`. */
  tab?: string
  icon: IconName
  subtitle?: string
  /** Small orange aside after the subtitle (e.g. something the restaurant still has to confirm). */
  subtitleNote?: string
  sticker?: { text: string; rotate: number; tone?: StickerTone }
}

/** Keyed by category id (`GET /menu`). A category missing here still renders with DEFAULT_META. */
export const CATEGORY_META: Record<string, CategoryMeta> = {
  shawarma: {
    tab: 'الشاورما',
    icon: 'shawarma',
    subtitle: 'من السيخ للصاج، طازة كل يوم',
    sticker: { text: 'سخنة من الصاج', rotate: -6 },
  },
  shawarma_lamb: {
    tab: 'ضاني',
    icon: 'lamb',
    subtitle: 'لحمة خروف، للي بحب الطعم القوي',
    sticker: { text: 'لحمة ضاني', rotate: 5, tone: 'orange' },
  },
  sandwiches: {
    tab: 'ساندويتشات',
    icon: 'burger',
    subtitle: 'كل ساندويش بيجي مع بطاطا وصوص',
    subtitleNote: '(بانتظار تأكيد المطعم)',
  },
  crispy: {
    tab: 'كرسبي',
    icon: 'crispy',
    subtitle: 'مقرمش من برا، طري من جوا',
    sticker: { text: 'مقرمش!', rotate: -7, tone: 'white' },
  },
  meals: { tab: 'وجبات', icon: 'plate', subtitle: 'صحن كامل، بيشبّع' },
  sharqi: {
    tab: 'الشرقي',
    icon: 'pot',
    subtitle: 'أكل البيت: منسف، مسخن، فتة وفخارات',
    sticker: { text: 'زي أكل الدار', rotate: -4 },
  },
  grills: {
    tab: 'مشاوي',
    icon: 'grill',
    subtitle: 'على الفحم، بالكيلو',
    sticker: { text: 'ريحة فحم 🔥', rotate: 6, tone: 'orange' },
  },
  pizza: { tab: 'بيتزا', icon: 'pizza', subtitle: 'اختار الحجم من البطاقة مباشرة' },
  salads: { title: 'السلطات والصوصات', tab: 'سلطات', icon: 'salad', subtitle: 'زيادة على طلبك' },
  cake: {
    tab: 'كيك',
    icon: 'cake',
    subtitle: 'كيك وحلويات من مطبخنا',
    sticker: { text: 'حلو على أصوله', rotate: -5, tone: 'white' },
  },
  drinks: { tab: 'مشروبات', icon: 'drink', subtitle: 'بارد ومنعش' },
}

export const DEFAULT_META: CategoryMeta = { icon: 'plate' }

/**
 * Display order approved in the menu prototype. Categories listed here come first in this order;
 * any other category from the API follows, in the API's `sort` order.
 */
export const DISPLAY_ORDER = [
  'shawarma',
  'shawarma_lamb',
  'sandwiches',
  'crispy',
  'meals',
  'sharqi',
  'grills',
  'pizza',
  'salads',
  'cake',
  'drinks',
]
