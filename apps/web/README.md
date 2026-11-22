# @baladna/web

Customer site and digital menu. See the [root README](../../README.md) for structure and commands.

## Hero

`src/features/hero/`: approved design `docs/mockups/hero-v5-variants.html?v=2`. Orange card with the بلدنا lockup (long kashida, the alif drawn as a shawarma skewer, a grill on its left), stickers, and two crossing marquee tapes. Motion is CSS-only and stops under `prefers-reduced-motion`.

## Menu and cart

- `/menu` (`src/features/menu/`): sticky category pills with scroll-spy, sections headed by `BrandLabel`, item cards with a quick "+", and an item sheet (native `<dialog>`: sizes as a segmented control, addons, note, qty).
- Data comes only through `getMenu()` in `menu.source.ts`. Today it maps `docs/menu-data.json` into the shared zod shapes; switching to `GET /menu` on the API is a change to that one function. The file lists what the JSON lacks (ids, images, availability, addons).
- `/cart` (`src/features/cart/`): client cart in localStorage (`cart.store.ts`, `useCart()`), qty edit, total. The count shows in `SiteNav` and in a sticky bottom bar on phones. No checkout yet.

## Not done yet

- Real SVG logo (the navbar mark is a placeholder).
- "مفتوح الآن" chip is static; wire it to opening hours.
- Pages linked from the hero and nav (`/scan`, `/order`, `/track`, `/contact`) don't exist yet.
- Menu: item photos, search, "الأكثر طلباً" badges, "خلص اليوم" state, checkout.
- Scroll section: the sandwich builds layer by layer (GSAP ScrollTrigger).
