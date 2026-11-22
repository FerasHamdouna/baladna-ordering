/** Menu page copy and per-category art. Copy moves to settings once the admin panel exists. */
export const MENU_COPY = {
  label: 'منيو بلدنا',
  title: 'شو بتحب تاكل اليوم؟',
  intro: 'اختار صنفك وحجمه وإضافاته، وبنجهّزه لك سخن. الأسعار بالشيكل.',
  tabsLabel: 'أقسام المنيو',
}

export type ThumbArt = 'wrap' | 'crispy' | 'plate' | 'cup' | 'cake' | 'pizza' | 'salad'

/** Line-art shown on the card until items get photos (MenuItem.imageUrl). */
export const CATEGORY_ART: Record<string, ThumbArt> = {
  shawarma: 'wrap',
  shawarma_lamb: 'wrap',
  sandwiches: 'wrap',
  crispy: 'crispy',
  cake: 'cake',
  drinks: 'cup',
  meals: 'plate',
  pizza: 'pizza',
  sharqi: 'plate',
  grills: 'plate',
  salads: 'salad',
}
