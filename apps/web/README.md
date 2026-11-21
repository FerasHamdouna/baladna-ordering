# @baladna/web

Customer site and digital menu. See the [root README](../../README.md) for structure and commands.

## Hero

`src/features/hero/`: approved design `docs/mockups/hero-v5-variants.html?v=2`. Orange card with the بلدنا lockup (long kashida, the alif drawn as a shawarma skewer, a grill on its left), stickers, and two crossing marquee tapes. Motion is CSS-only and stops under `prefers-reduced-motion`.

## Not done yet

- Real SVG logo (the navbar mark is a placeholder).
- "مفتوح الآن" chip is static; wire it to opening hours.
- Pages linked from the hero and nav (`/menu`, `/scan`, `/order`, `/track`, `/contact`, `/cart`) don't exist yet.
- Scroll section: the sandwich builds layer by layer (GSAP ScrollTrigger).
