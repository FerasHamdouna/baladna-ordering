# @baladna/api

Fastify + Drizzle (postgres.js) API for Baladna. PRD §8 / §9.

## Setup (local)

1. PostgreSQL 17 running locally. Create the database:

   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -U postgres -h localhost baladna_dev
   ```

2. Copy `.env.example` to `.env` and set `DATABASE_URL` (the real `.env` is git-ignored).
3. From the repo root:

   ```powershell
   npm run db:migrate -w @baladna/api   # apply src/db/migrations
   npm run db:seed -w @baladna/api      # menu + tables 1–12 + payment settings (safe to re-run)
   npm run dev -w @baladna/api          # http://localhost:4000
   ```

After changing `src/db/schema.ts`, run `npm run db:generate -w @baladna/api` to create a new migration, review the SQL, and commit it.

## Environment variables

Validated with zod at startup (`src/config.ts`); the process exits with a list of problems if any are invalid. `apps/api/.env` is loaded automatically when present.

| Var                           | Required | Default                     | Notes                                                                                                                            |
| ----------------------------- | -------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                | yes      |                             | `postgres://…`. On Neon add `?sslmode=require`.                                                                                  |
| `PORT`                        | no       | `4000`                      | Render sets this.                                                                                                                |
| `CORS_ORIGIN`                 | no       | `http://localhost:3000`     | Comma-separated list of allowed browser origins (web dev + Vercel URL).                                                          |
| `NODE_ENV`                    | no       | `development`               |                                                                                                                                  |
| `TRUST_PROXY`                 | no       | `false`                     | Set `true` on Render so `req.ip` (rate limits) is the client, not the proxy.                                                     |
| `ORDER_RATE_LIMIT_MAX`        | no       | `10`                        | Orders per IP per window. Generous on purpose: restaurant Wi‑Fi and mobile CGNAT share IPs.                                      |
| `ORDER_RATE_LIMIT_WINDOW_SEC` | no       | `600`                       | Window for the limit above.                                                                                                      |
| `RECEIPTS_DIR`                | no       | `apps/api/storage/receipts` | Local receipt storage (dev). Git-ignored (`apps/api/.gitignore`).                                                                |
| `RECEIPT_URL_SECRET`          | **prod** | dev-only fallback           | HMAC key for signed receipt links, 32+ chars. The server refuses to start in production without it.                              |
| `RECEIPT_URL_TTL_SEC`         | no       | `300`                       | Lifetime of a signed receipt link on the cashier board.                                                                          |
| `STAFF_SESSION_SECRET`        | **prod** | dev-only fallback           | HMAC key for staff sessions, 32+ chars, different from the receipt secret. The server refuses to start in production without it. |
| `STAFF_SESSION_TTL_HOURS`     | no       | `14`                        | Staff session lifetime (one shift).                                                                                              |
| `STAFF_COOKIE_SAMESITE`       | no       | `lax`                       | `lax` for localhost / same-site. Set `none` (adds `Secure`) when web and API are on different sites (Vercel + Render).           |
| `STAFF_LOGIN_MAX_FAILURES`    | no       | `5`                         | Wrong PINs per IP before a lockout.                                                                                              |
| `STAFF_LOGIN_LOCKOUT_SEC`     | no       | `900`                       | Lockout window.                                                                                                                  |
| `WEB_URL`                     | no       | `http://localhost:3000`     | Only read by `db:seed:ordering` to print the QR URLs (`${WEB_URL}/t/<token>`).                                                   |

## Money

All prices and totals are stored as **integer agorot** (1 ILS = 100 agorot) so sums never hit floating-point error. The API converts at the edge (`src/money.ts`): every `price` in a response is a plain number in **ILS** (`30` = 30 ₪, `12.5` = 12.50 ₪), matching `@baladna/shared`.

## Layout

```
src/
  index.ts          start the server
  app.ts            buildApp(): plugins + routes (no listen; usable in tests)
  config.ts         env validation
  money.ts          agorot <-> ILS
  db/schema.ts      Drizzle tables (categories, items, item_variants, item_addons, tables,
                    orders, order_items, table_calls, ratings, staff, settings)
  db/migrations/    generated by drizzle-kit
  db/migrate.ts     applies migrations
  db/seed.ts        idempotent menu seed
  db/seed-ordering.ts  tables 1–12 (QR tokens) + payment settings, idempotent
  db/seed-staff.ts  three DEV-ONLY staff accounts with public PINs (refuses in production)
  errors.ts         HttpError + error handler (every error is { error, message, details? })
  rate-limit.ts     in-memory per-IP sliding window
  time.ts           Asia/Gaza business date / opening hours
  storage/          ReceiptStorage interface (local disk in dev) + signed receipt URLs
  realtime/         Socket.IO on the same HTTP server
  modules/menu/     GET /menu
  modules/orders/   POST /orders, GET /orders/:code, receipt, arrived
  modules/settings/ GET /settings/payment
  modules/receipts/ GET /receipts/* (signed links only)
  modules/staff/    PIN login, sessions, requireRole guard, cashier board, kitchen, order actions
  modules/table-calls/  POST /tables/:token/call, staff list/resolve
test/               node:test suites (npm test)
```

## Seed

`db:seed` upserts categories by id (the slug from `menu-data.json`), items by `(category_id, name_ar)` and variants by `(item_id, label)`. Nothing is deleted, so re-running it updates prices in place and never duplicates rows. Arabic names are copied exactly. An item with a single `price` becomes one variant labelled **`عادي`**. The الشرقي groups are flattened into one category in printed order. At the end the seed prints what it skipped and what needs review: uncertain names, unreadable descriptions, fields with no column yet (`pieces`, `flavors_ar`), and the printed-vs-old-site price differences (printed prices are used).

## Endpoints

### `GET /health`

`{ "ok": true, "statuses": 10 }`. Does not touch the DB; used by the keep-awake ping.

### `GET /menu`

The public menu: active categories in `sort` order, each with its **available** items (also in `sort` order), their variants and available addons. Categories with no available items are left out. The body is validated with `MenuResponse` from `@baladna/shared` before it is sent.

```ts
import type { MenuResponse } from '@baladna/shared'

// MenuResponse =
{
  currency: 'ILS',
  categories: Array<{
    id: string            // slug, e.g. "shawarma"
    nameAr: string
    nameEn?: string
    sort: number
    items: Array<{        // = MenuItem
      id: string          // uuid
      categoryId: string
      nameAr: string
      nameEn?: string
      description?: string
      imageUrl?: string
      isAvailable: boolean
      isFeatured: boolean
      variants: Array<{ id: string; label: string; price: number }> // at least 1; price in ILS
      addons: Array<{ id: string; name: string; price: number }>
    }>
  }>
}
```

Example (shortened):

```json
{
  "currency": "ILS",
  "categories": [
    {
      "id": "shawarma",
      "nameAr": "الشاورما",
      "sort": 0,
      "items": [
        {
          "id": "…",
          "categoryId": "shawarma",
          "nameAr": "بيتا شاورما",
          "isAvailable": true,
          "isFeatured": false,
          "variants": [{ "id": "…", "label": "عادي", "price": 12 }],
          "addons": []
        }
      ]
    }
  ]
}
```

Caching: `Cache-Control: public, max-age=60, stale-while-revalidate=86400, stale-if-error=604800` plus a strong `ETag`. Send `If-None-Match` to get a `304` with no body. The server also keeps the built response in memory for 30 s (`invalidateMenuCache()` in `menu.service.ts` clears it; admin edits must call it).

## Ordering

Contracts live in `@baladna/shared` (`src/ordering.ts`): `CreateOrderInput`, `CreateOrderResponse`, `OrderPublic`, `ReceiptFields`, `ArrivedInput`, `PaymentSettings`, `PaymentMethod`, `PalestinianMobile`, `SOCKET_EVENTS`, `ORDER_ROOM`, `ApiError`.

### Order flow (PRD §3–§5)

1. `GET /settings/payment` → show the wallets.
2. `POST /orders` → the server prices everything from the DB, allocates a code (`B-001`, `B-002`, … restarting every day in Asia/Gaza time), sets `pending_payment` and `paymentDeadline = now + payment_timeout_minutes` (20). The response holds an **`accessToken`**: keep it on the device (localStorage, keyed by code).
3. The customer transfers the money in their bank/PalPay app, then `POST /orders/:code/receipt` with the token → `payment_submitted`.
4. The cashier confirms (→ `confirmed`) or rejects with a reason (→ `rejected`; the customer can upload again). See [Staff](#staff).
5. Preorder only: at the restaurant the customer taps "وصلت" → `POST /orders/:code/arrived` sets `arrivedAt`; the kitchen starts after that.
6. Unpaid orders past `paymentDeadline` become `expired` (checked on every read, and by a 60 s sweep).

Every change is pushed to Socket.IO room `order:<code>` as `order:updated`.

Every error body is `ApiError`: `{ error: "machine_code", message: "Arabic text for the customer", details? }`.

### `POST /orders`

Rate-limited per IP (`ORDER_RATE_LIMIT_MAX` per `ORDER_RATE_LIMIT_WINDOW_SEC`; `429` + `Retry-After`). The limiter is **in memory**: it resets on restart and is per process, which is fine for one Render instance. Move it to Redis/Postgres before running more than one.

Body = `CreateOrderInput` (discriminated by `type`). Unknown keys such as `price`, `unitPrice` or `total` are stripped and ignored. Prices always come from the DB, and each line stores its `unit_price` (variant + addons, agorot) with name/label/addon snapshots.

```jsonc
// dine_in: tableToken from the table's QR code (customerName optional)
{
  "type": "dine_in",
  "tableToken": "ovlxBGX8UkHMA8lM",
  "paymentMethod": "bop",
  "items": [{ "itemId": "…uuid", "variantId": "…uuid", "qty": 2, "addonIds": [], "note": "بدون ثوم" }],
  "note": "optional",
}
// pickup: name + Palestinian mobile (059/056; +970/+972 accepted; stored as 05XXXXXXXX) + pickupTime (ISO)
{ "type": "pickup", "customerName": "فراس", "phone": "0599123456", "pickupTime": "2026-11-22T18:30:00+02:00", "paymentMethod": "palpay", "items": [] }
// preorder: name + phone
{ "type": "preorder", "customerName": "فراس", "phone": "0599123456", "paymentMethod": "bop", "items": [] }
```

Rules: 1–30 lines, qty 1–20, up to 10 addons per line, notes up to 200 chars. dine_in needs an active table token (`422 invalid_table`). `pickupTime` must be between 5 min ago and 12 h ahead, and inside `settings.opening_hours` when that key exists (`422 outside_opening_hours`). Unavailable items, a variant of another item, or unknown addons → `422 item_unavailable | invalid_variant | invalid_addon` with `details.index`. Schema errors → `400 validation_failed` with `details: [{ path, message }]`.

Response `201` = `CreateOrderResponse`:

```json
{
  "accessToken": "Q2x1Zy1rZXktZm9yLXRoaXMtb3JkZXI",
  "order": {
    "code": "B-027",
    "type": "dine_in",
    "status": "pending_payment",
    "statusLabel": "بانتظار الدفع",
    "items": [
      {
        "itemId": "…",
        "variantId": "…",
        "nameAr": "بيتا شاورما",
        "variantLabel": "عادي",
        "qty": 2,
        "unitPrice": 15.5,
        "lineTotal": 31,
        "addons": [{ "id": "…", "name": "جبنة", "price": 3.5 }],
        "note": null
      }
    ],
    "currency": "ILS",
    "total": 31,
    "note": null,
    "tableNumber": 4,
    "pickupTime": null,
    "paymentMethod": "bop",
    "paymentDeadline": "2026-11-22T16:20:00.000Z",
    "rejectReason": null,
    "timestamps": {
      "createdAt": "2026-11-22T16:00:00.000Z",
      "paymentSubmittedAt": null,
      "rejectedAt": null,
      "expiredAt": null,
      "confirmedAt": null,
      "arrivedAt": null,
      "preparingAt": null,
      "readyAt": null,
      "completedAt": null,
      "closedAt": null
    }
  }
}
```

### `GET /orders/:code`

Public tracking. Returns `OrderPublic` (as above). It never contains the phone, the customer name, the receipt, the sender/reference or the token. Codes repeat across days, so the latest order with that code is returned; pass `?token=<accessToken>` (or the `x-order-token` header) to pin the exact order. Otherwise `404 order_not_found`. `Cache-Control: no-store`.

### `POST /orders/:code/receipt`

Header `x-order-token: <accessToken>` (missing → `401 token_required`, wrong → `404`). Body `multipart/form-data`:

| field           | notes                                                              |
| --------------- | ------------------------------------------------------------------ |
| `receipt`       | the image: JPEG, PNG or WebP, up to 5 MB. Detected by magic bytes. |
| `paymentSender` | optional, name on the transfer (2–60 chars)                        |
| `paymentRef`    | optional, transfer reference or its last 4 digits (4–40 chars)     |

Either the image or **both** `paymentSender` + `paymentRef` is required (the PRD §4 fallback when the upload keeps failing; `400 receipt_required`). Non-images → `415 unsupported_file` (the file name and the client's MIME type are ignored); over 5 MB → `413`; wrong status (already submitted, confirmed, expired) → `409 invalid_status`. Allowed from `pending_payment` or `rejected` (a re-upload clears `rejectReason`), checked with `canTransition`. Rate-limited to 20 per IP per 10 min. Response `200` = `OrderPublic` with `status: "payment_submitted"`.

```powershell
curl.exe -X POST http://localhost:4000/orders/B-027/receipt -H "x-order-token: <accessToken>" -F "receipt=@receipt.jpg" -F "paymentSender=Feras" -F "paymentRef=4821"
```

### Receipts are private

The image is stored through the `ReceiptStorage` interface (`src/storage/receipt-storage.ts`). In dev that is `LocalReceiptStorage`, writing under `RECEIPTS_DIR` (git-ignored). `orders.payment_proof_url` holds an opaque key (`receipts/2026-11-22/<uuid>.jpg`), not a URL. There is no static folder and no listing route. A receipt is only served by `GET /receipts/<…>?exp=<unix>&sig=<hmac>`, a link minted with `signReceiptPath(key, RECEIPT_URL_SECRET, RECEIPT_URL_TTL_SEC)` (HMAC-SHA256 over key + expiry; tampered or expired → `403`). Only the staff endpoints should mint these. To swap in Cloudinary/R2, implement `ReceiptStorage` with a private bucket and pass it to `buildApp({ storage })`.

Mint a link by hand in dev (from `apps/api`):

```powershell
npx tsx -e "import('./src/storage/signed-url.ts').then((m) => console.log(m.signReceiptPath('receipts/2026-11-22/UUID.jpg', 'dev-only-receipt-secret-do-not-use-in-production', 300)))"
```

### `POST /orders/:code/arrived`

Preorder only (`409 not_preorder` otherwise). Header `x-order-token`. Body `ArrivedInput`: `{}`, or `{ "tableToken": "…" }` when the customer scanned a table QR code, which attaches the order to that table. Allowed once payment is submitted or confirmed (`409 invalid_status` before). Idempotent: a second call returns the order unchanged. Sets `timestamps.arrivedAt`; the status does not change. Response `200` = `OrderPublic`.

### `GET /settings/payment`

`PaymentSettings`, read from the `settings` table (`payment_methods`, `payment_timeout_minutes`). `Cache-Control: public, max-age=60`.

```json
{
  "methods": [
    {
      "method": "bop",
      "label": "بنك فلسطين",
      "accountNumber": "0000000-TODO-FAKE",
      "accountHolder": "TODO: اسم صاحب الحساب"
    },
    {
      "method": "palpay",
      "label": "PalPay",
      "accountNumber": "0590000000-TODO-FAKE",
      "accountHolder": "TODO: اسم صاحب المحفظة"
    }
  ],
  "paymentTimeoutMinutes": 20
}
```

**The seeded numbers are fake placeholders (TODO).** Put the real ones in the `payment_methods` row of `settings` before launch; the seed never overwrites an existing setting. Optional `opening_hours` row: `{ "open": "11:00", "close": "01:00" }` (Asia/Gaza; a close earlier than open means past midnight).

### Realtime (Socket.IO)

Same server and port as the API, path `/socket.io`. CORS follows `CORS_ORIGIN`.

```ts
import { io } from 'socket.io-client'
import { SOCKET_EVENTS, type OrderPublic } from '@baladna/shared'

const socket = io(API_URL, { transports: ['websocket', 'polling'] })
// Join on EVERY connect, including automatic reconnects: rooms do not survive a reconnect.
socket.on('connect', async () => {
  const res = await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.orderJoin, { code })
  if (res.ok) render(res.order) // fresh state; covers anything missed while offline
})
socket.on(SOCKET_EVENTS.orderUpdated, (order: OrderPublic) => render(order))
```

- `order:join` `{ code }` → ack `{ ok: true, order: OrderPublic }` or `{ ok: false, error: "order_not_found" }`. Joins room `order:<code>`.
- `order:leave` `{ code }`.
- `order:updated` (server → client): `OrderPublic` after every change (created, receipt, arrived, expired, and every staff action).

Reconnect + refetch: Socket.IO retries by itself, but updates sent while the phone was offline are **not** replayed. On every `connect`, join again and render the ack's `order` (or `GET /orders/:code`). Also refetch on `visibilitychange` when the tab becomes visible, and poll `GET /orders/:code` every ~15 s while the socket is disconnected.

### Tables and QR codes

`npm run db:seed:ordering -w @baladna/api` (also part of `db:seed`) creates tables 1–12 with random tokens and prints each token with its QR URL `${WEB_URL}/t/<token>`. Existing tables keep their token, so printed QR codes stay valid. The web app reads the token from that URL and sends it as `tableToken`.

### Tests

```powershell
npm test -w @baladna/api
```

`test/orders.test.ts` boots the real app on a random port against `DATABASE_URL` (needs `db:migrate` + `db:seed`), keeps receipts in a temp folder, and deletes the orders it creates. It covers each order type, sequential codes, price tampering ignored (`unit_price` from the DB), bad table token, bad variant, bad phone, 429, tracking hiding private fields, token required, wrong file type (magic bytes), 413, signed/unsigned/tampered/expired receipt links, re-upload after a rejection, expiry, the arrived rules, and a `socket.io-client` that receives `order:updated`. `test/unit.test.ts` covers phone parsing, magic bytes, opening hours past midnight and the limiter.

`test/staff.test.ts` (same setup; creates its own staff with private PINs and removes them afterwards) covers login, wrong/malformed PIN, lockout, the CSRF origin check, logout revocation, the role guard, the full confirm → kitchen → start → ready → handover → close path with timestamps, reject with a reason + re-upload, the preorder kept out of the kitchen until arrived, table calls (dedupe, rate limit, resolve) and the staff + customer socket events. `test/staff-unit.test.ts` covers PIN hashing, session tokens, cookies, the lockout and the action rules without a database.

## Staff

Shapes live in `packages/shared/src/staff.ts` (`StaffOrder`, `CashierBoard`, `KitchenOrder`, `KitchenBoard`, `TableCall`, `StaffOrderAction`, `STAFF_ACTION_ROLES`, `STAFF_ACTION_PATH`, `REJECT_REASONS_AR`, `STAFF_SOCKET_EVENTS`...). Errors are the usual `ApiError`.

### Roles

| Role      | Can                                                                               |
| --------- | --------------------------------------------------------------------------------- |
| `cashier` | board, confirm / reject payment, arrived (preorder), handover, close, table calls |
| `kitchen` | kitchen screen, start, ready                                                      |
| `admin`   | everything                                                                        |

Enforced in the API by `requireRole(...)` (`src/modules/staff/auth.ts`): no or bad session → `401 staff_auth_required`, wrong role → `403 forbidden`. The role is re-read from the `staff` row on every request, so deactivating a member or changing their role takes effect at once. Customers (order access token only) get `401` on every `/staff/*` route.

### Dev PINs (DEV ONLY)

`npm run db:seed:staff -w @baladna/api` (also part of `db:seed`) creates or resets:

| Name           | Role      | PIN    |
| -------------- | --------- | ------ |
| كاشير (تجريبي) | `cashier` | `1111` |
| مطبخ (تجريبي)  | `kitchen` | `2222` |
| مدير (تجريبي)  | `admin`   | `9999` |

These PINs are public. The seed refuses to run with `NODE_ENV=production`. Before launch, create real staff with unique 4–6 digit PINs (login is PIN-only, so two active members must never share a PIN) and deactivate these (`is_active = false`).

### Sessions

`POST /staff/login` `{ "pin": "1111" }` → `StaffLoginResponse`:

```json
{
  "staff": { "id": "…", "name": "كاشير (تجريبي)", "role": "cashier" },
  "token": "eyJzdWIiOi….Qk3…",
  "expiresAt": "2026-11-28T08:00:00.000Z"
}
```

It also sets `baladna_staff=<token>; Path=/; HttpOnly; SameSite=<STAFF_COOKIE_SAMESITE>; Max-Age=…` (plus `Secure` in production or with `none`). From the web app use `fetch(url, { credentials: 'include' })` (CORS allows credentials for `CORS_ORIGIN`), or send `Authorization: Bearer <token>`. The token is an HMAC-signed payload (staff id, role, issued, expires). PINs are hashed with scrypt and compared in constant time, and every active member is checked so the timing does not leak which one matched.

- Wrong PIN → `401 invalid_pin`. After `STAFF_LOGIN_MAX_FAILURES` wrong PINs from one IP within `STAFF_LOGIN_LOCKOUT_SEC` → `429 login_locked` with `Retry-After`, even for the right PIN. In memory, resets on restart. Restaurant Wi‑Fi shares one IP, so a customer typing PINs can lock the counter tablet out for that window.
- A cookie-authenticated write whose `Origin` is not in `CORS_ORIGIN` → `403 bad_origin` (CSRF).
- `POST /staff/logout` → `{ "ok": true }`, clears the cookie and revokes every session of that member on all devices (`staff.sessions_valid_after`).
- `GET /staff/me` → `StaffMe` `{ id, name, role }`.

The POSTs below take no body unless stated. Send none (and no `content-type`), or `{}` with `content-type: application/json`: Fastify rejects an empty body labelled JSON.

### Cashier

`GET /staff/orders/board` (cashier) → `CashierBoard`:

```jsonc
{
  "serverTime": "2026-11-27T18:00:00.000Z",
  "columns": {
    "pending_payment": [],
    "payment_submitted": [/* StaffOrder */],
    "rejected": [],
    "confirmed": [],
    "preparing": [],
    "ready": [],
    "handed_over": [],
    "recent": [],
  },
}
```

Active orders from the last 24 h. `handed_over` = served / picked up, waiting to be closed. `recent` = closed or expired in the last 3 h (max 30). `payment_submitted` is oldest first, the rest newest first. A `StaffOrder` is `OrderPublic` plus:

```json
{
  "id": "…",
  "customerName": "سامي",
  "phone": "0599000111",
  "paymentSender": "Feras H",
  "paymentRef": "4821",
  "receiptUrl": "/receipts/2026-11-27/<uuid>.jpg?exp=1795…&sig=…",
  "receiptUrlExpiresAt": "…",
  "isDemo": false,
  "inKitchen": false,
  "actions": ["confirm_payment", "reject_payment"]
}
```

`receiptUrl` is relative to the API origin and expires after `RECEIPT_URL_TTL_SEC`; refetch the board for a fresh one. `actions` lists what the current state allows (not filtered by the viewer's role; `STAFF_ACTION_ROLES` has that, `STAFF_ACTION_PATH` the URL segment).

Every action returns the updated `StaffOrder`, goes through `canTransition`, applies with a compare-and-set on the current status (two taps at once: one wins, the other gets `409 invalid_status`), stamps its timestamp and broadcasts. A transition the state machine forbids → `409 invalid_transition` with `details: { from, to }`. Unknown code → `404 order_not_found` (codes repeat across days; the latest order with that code is used).

| `POST /staff/orders/:code/…` | Roles          | Transition                                                                     | Sets                                                  |
| ---------------------------- | -------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `confirm-payment`            | cashier, admin | `payment_submitted → confirmed`                                                | `confirmed_at`, `payment_reviewed_by`                 |
| `reject-payment`             | cashier, admin | `payment_submitted → rejected`                                                 | `rejected_at`, `reject_reason`, `payment_reviewed_by` |
| `arrived`                    | cashier, admin | none (preorder in `payment_submitted` / `confirmed`)                           | `arrived_at`, optional table                          |
| `start`                      | kitchen, admin | `confirmed → preparing` (a preorder only once arrived, else `409 not_arrived`) | `preparing_at`                                        |
| `ready`                      | kitchen, admin | `preparing → ready`                                                            | `ready_at`                                            |
| `handover`                   | cashier, admin | `ready → served` (dine-in) or `picked_up` (pickup / preorder)                  | `completed_at`                                        |
| `close`                      | cashier, admin | `served / picked_up → closed`                                                  | `closed_at`                                           |

- `reject-payment` body: `{ "reason": "المبلغ ناقص" }` (required, 2–200 chars). Offer `REJECT_REASONS_AR` as chips plus free text. The customer sees it as `rejectReason` and can upload again (`rejected → payment_submitted` clears it).
- `arrived` body (optional): `{ "tableNumber": 4 }` seats the preorder at that table. Idempotent.

### Kitchen

`GET /staff/kitchen` (kitchen) → `KitchenBoard` `{ serverTime, confirmed: KitchenOrder[], preparing: [...], ready: [...] }`, oldest first. A preorder appears only once `arrived_at` is set.

```json
{
  "code": "B-014",
  "type": "dine_in",
  "status": "confirmed",
  "statusLabel": "تم التأكيد",
  "tableNumber": 3,
  "customerName": null,
  "pickupTime": null,
  "note": null,
  "items": [{ "nameAr": "شاورما دجاج", "variantLabel": "عادي", "qty": 2, "addons": ["جبنة"], "note": "بدون بصل" }],
  "inKitchen": true,
  "confirmedAt": "…",
  "arrivedAt": null,
  "preparingAt": null,
  "readyAt": null,
  "minutesSinceConfirmed": 4
}
```

No prices, phone or payment data. Actions: `POST /staff/orders/:code/start` and `/ready` (table above).

### Table calls

- `POST /tables/:token/call` (customer, with the table's QR token) `{ "type": "waiter" | "bill" }` → `201 { call: TableCall, alreadyOpen: false }`, or `200 { call, alreadyOpen: true }` when that table already has an open call of that type (partial unique index `table_calls_open_uq`). Bad token → `404 invalid_table`. Rate limit: 6 per 5 min per IP + table → `429`.
- `GET /staff/table-calls` (cashier) → open `TableCall[]`, oldest first: `{ id, tableNumber, type, typeLabel, createdAt, resolvedAt: null }`.
- `POST /staff/table-calls/:id/resolve` (cashier) → the `TableCall` with `resolvedAt` set (idempotent; records `resolved_by`).

### Staff realtime

```ts
import { io } from 'socket.io-client'
import { STAFF_SOCKET_EVENTS } from '@baladna/shared'

// An admin can add auth.board: 'kitchen' | 'cashier'.
const socket = io(API_URL, { auth: { token }, withCredentials: true })
socket.on('connect', refetchBoard) // the server re-joins the room; events missed offline are not replayed
socket.on('connect_error', (e) => e.message === 'unauthorized' && goToLogin())
socket.on(STAFF_SOCKET_EVENTS.orderNew, upsertCard)
```

The handshake is verified (an explicit bad token → `connect_error` `unauthorized`; the session cookie works too). Cashiers join `staff:cashier`, kitchen `staff:kitchen`, admins the room named by `auth.board` (default cashier).

| Event                 | Room            | Payload        | When                                                                                   |
| --------------------- | --------------- | -------------- | -------------------------------------------------------------------------------------- |
| `order:new`           | `staff:cashier` | `StaffOrder`   | a customer placed an order                                                             |
| `order:updated`       | `staff:cashier` | `StaffOrder`   | every change (receipt, expiry, arrived, every staff action)                            |
| `order:updated`       | `staff:kitchen` | `KitchenOrder` | while the order is on the kitchen screen, and once when it leaves (`inKitchen: false`) |
| `table-call:new`      | `staff:cashier` | `TableCall`    | a new table call                                                                       |
| `table-call:resolved` | `staff:cashier` | `TableCall`    | a call was resolved                                                                    |

Customer rooms (`order:<code>`) keep receiving `order:updated` with `OrderPublic` for every change, staff actions included. A staff socket should not `order:join`: the event name is the same with a different payload.

### TODO

- Warn the cashier when a `paymentRef` was already used on another order (PRD §4).
- Staff management for admins (create staff, set PINs); today only the dev seed creates staff.
- Move the rate limiter to shared storage if the API runs more than one instance.
- A Cloudinary/R2 `ReceiptStorage` for production (Render's disk is ephemeral).
- Real payment numbers and opening hours in `settings`.
