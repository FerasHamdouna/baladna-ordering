/**
 * Photos for the «من مطبخنا» strip. Entries without `src` render as labelled
 * placeholder slots until the restaurant sends real photos: add the file to
 * public/images/ and set `src` (and `alt`) on the matching entry.
 */
export type KitchenPhoto = {
  label: string
  src?: string
  alt?: string
}

export const KITCHEN_PHOTOS: KitchenPhoto[] = [
  { label: 'السيخ', src: '/images/photo-spit.jpg', alt: 'سيخ الشاورما في مطعم بلدنا' },
  { label: 'واجهة المطعم' },
  { label: 'فرشوحة عالصاج' },
  { label: 'طبق مشاوي' },
  { label: 'الصالة' },
  { label: 'وجبة كرسبي' },
  { label: 'الشيف' },
  { label: 'كيك بلدنا' },
]
