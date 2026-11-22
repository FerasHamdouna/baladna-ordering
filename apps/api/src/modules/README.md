# modules

One folder per domain: `menu/`, `orders/`, `settings/`, `receipts/` (built); `staff/`, `ratings/` (later).

Each module follows the same layers:

- `*.routes.ts`: HTTP handlers. Validate input with the zod schemas from `@baladna/shared`, call the service, shape the response. No SQL here.
- `*.service.ts`: business rules (for example, order transitions go through `canTransition` from `@baladna/shared`).
- `*.repository.ts`: Drizzle queries only.
