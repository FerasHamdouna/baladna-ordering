/**
 * Restaurant contact details shown on the home page, footer and mobile menu.
 * TODO: load from the settings API once the admin screen exists.
 */
export const RESTAURANT = {
  name: 'مطعم ومطبخ بلدنا',
  tagline: 'الطعم على أصوله',
  address: 'غزة - الرمال، الجندي المجهول، شارع عبد القادر الحسيني',
  shortAddress: 'غزة - الرمال',
  phone: '0597766566',
  phoneHref: 'tel:0597766566',
  whatsappHref: 'https://wa.me/970597766566',
  instagramHandle: '@baladna.rest',
  instagramHref: 'https://www.instagram.com/baladna.rest',
  facebookHref: 'https://www.facebook.com/Baladna.Rest',
  // TODO: real Google Maps link once the restaurant confirms the pin.
  mapsHref: '#visit',
} as const
