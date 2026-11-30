/**
 * The starting «من مطبخنا» strip. The real list lives in the database (`home_photos`, managed in
 * the settings → «الصفحة الرئيسية»; migration 0006 inserted these same photos). This copy is only
 * shown when the API cannot be reached.
 *
 * TEMPORARY: every `/images/sample/*` photo is a free Unsplash stock photo (Unsplash License),
 * not Baladna's kitchen. The owner replaces them from the settings before launch.
 */
export const KITCHEN_PHOTOS: { src: string; alt: string }[] = [
  { src: '/images/photo-spit.jpg', alt: 'سيخ الشاورما في مطعم بلدنا' },
  { src: '/images/sample/sample-front.jpg', alt: 'واجهة المطعم' },
  { src: '/images/sample/sample-saj.jpg', alt: 'خبز الصاج' },
  { src: '/images/sample/sample-grill.jpg', alt: 'طبق مشاوي' },
  { src: '/images/sample/sample-hall.jpg', alt: 'صالة المطعم' },
  { src: '/images/sample/sample-crispy.jpg', alt: 'وجبة كرسبي' },
  { src: '/images/sample/sample-chef.jpg', alt: 'الشيف على المشاوي' },
  { src: '/images/sample/sample-cake.jpg', alt: 'قطعة كيك' },
]
