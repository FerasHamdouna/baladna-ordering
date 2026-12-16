# بلدنا Baladna

Digital menu and ordering system for a restaurant: customer website and QR table ordering, cashier and kitchen screens with real-time updates, and an owner dashboard for the menu, photos and reports.

**Stack:** Next.js, TypeScript, Tailwind CSS, Fastify, Socket.IO, Drizzle ORM, PostgreSQL, zod, npm workspaces.

Built by **Feras Hamdouna**, Full Stack Developer. [Portfolio](https://ferashamdouna.vercel.app/en?utm_source=github&utm_medium=repo) · [GitHub](https://github.com/FerasHamdouna)

Website, digital menu and ordering system for مطعم ومطبخ بلدنا (Gaza). Product spec: [docs/PRD.md](docs/PRD.md), brand: [docs/brand-identity.md](docs/brand-identity.md).

## Layout (npm workspaces)

```
apps/
  web/            Next.js 16 + Tailwind 4: customer site, menu, staff screens
  api/            Fastify + Socket.IO + Drizzle ORM on PostgreSQL
packages/
  shared/         zod schemas + types used by both (menu shapes, order state machine)
docs/             PRD, brand, menu data, mockups
```

### apps/web/src

```
app/
  layout.tsx          html/RTL, fonts
  globals.css         brand tokens (@theme)
  (site)/             customer pages; layout adds SiteNav
  (staff)/            cashier / kitchen / admin (next)
features/<name>/      one folder per feature: components + data + CSS Module
components/ui/        shared primitives: ButtonLink, Chip, BrandLabel, Sticker
components/layout/    SiteNav, NavLinks
lib/                  small helpers (cn)
```

Conventions: Tailwind for layout and spacing; CSS Modules only for things Tailwind can't express cleanly (keyframes, clip-path, SVG parts). Page copy that will later come from the API lives in `*.data.ts` next to the feature, not inside components.

### apps/api/src

`modules/<domain>/` with `routes → service → repository` layers, `db/` (Drizzle schema, migrations, seed), `realtime/` (Socket.IO). See the README in each folder.

## Commands

```bash
npm install --prefer-offline   # once, from the repo root
npm run dev                    # web on http://localhost:3000
npm run build                  # production build of web
npm run typecheck              # all workspaces
npm run lint                   # ESLint (web)
npm run format                 # Prettier
npm run dev -w @baladna/api    # api on http://localhost:4000 (/health)
```
