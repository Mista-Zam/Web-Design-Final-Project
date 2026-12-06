# Viridian Exchange

Viridian Exchange is a multi-vendor B2B marketplace for agricultural supplies. Vendors manage catalogs, inventory, and orders; buyers browse and filter products, keep a persistent cart, and check out atomically across multiple vendors; administrators govern vendors, users, platform orders, and the security audit trail.

The application keeps the original Node.js + Express + SQLite stack and uses a server-rendered SPA shell with vanilla ES modules, Bootstrap 5, and Chart.js. There is no client framework or build step.

## Highlights

- **Multi-vendor checkout** — one cart can contain products from several vendors; checkout creates one order per vendor inside a single `BEGIN IMMEDIATE` transaction. Stock, order rows, order items, stock movements, and notifications commit or roll back together.
- **Vendor workspace** — catalog CRUD, stock adjustments with movement history, order status transitions, low-stock alerts, and 7/30/90-day or 12-month analytics.
- **Admin governance** — platform KPIs, vendor approval/suspension, user directory, platform-wide orders, and an append-only security audit log.
- **Fetch-driven storefront** — product search/filtering/facets, product and vendor detail views, cart, checkout, order history, reviews, and notifications all use `fetch` against the JSON API.
- **Defense in depth** — PBKDF2-SHA256 password hashing, database-backed sessions, signed double-submit CSRF tokens, role-based access control, server-side validation, output escaping, CSP, and origin checks.
- **Two optional advanced features**
  - **API rate limiting + audit logging** — fixed-window limits on all `/api` traffic and a stricter limit for vendor/admin mutations, with response-aware audit records.
  - **Real-time notifications** — Server-Sent Events (SSE) push newly committed notifications to signed-in users without polling or page reloads.

## Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js **22.5+** (uses the built-in `node:sqlite` module) |
| Server | Express 4 |
| Database | SQLite (WAL mode, foreign keys, prepared statements) |
| Frontend | Vanilla ES modules, Bootstrap 5, Chart.js 4 |
| Auth | PBKDF2-SHA256 (310,000 iterations), custom session table, signed CSRF cookie |
| Tests | Node.js built-in test runner + `fetch` |

## Repository layout

```text
.
├── backend/
│   ├── app/
│   │   ├── app.js                 # Express wiring, security headers, SPA fallback
│   │   ├── server.js              # HTTP entry point and graceful shutdown
│   │   ├── db/
│   │   │   ├── index.js           # SQLite singleton, schema bootstrap, transactions
│   │   │   ├── schema.sql         # 3NF schema, indexes, views
│   │   │   └── seed.js            # Deterministic demo data
│   │   ├── middleware/
│   │   │   ├── auth.js            # PBKDF2, sessions, CSRF, RBAC
│   │   │   ├── audit.js           # Append-only audit logging
│   │   │   └── rateLimit.js       # Fixed-window rate limiter
│   │   ├── routes/                # auth, catalog, cart, orders, vendor, admin, notifications
│   │   └── services/              # queries, validation, notifications, utilities
│   ├── config/index.js            # Root/path resolution and environment config
│   └── manage.js                  # CLI: seed, reset, status (manage.py equivalent)
├── static/
│   ├── css/app.css                # Product identity and responsive component styles
│   ├── images/                    # Product, category, hero, and brand images
│   ├── js/
│   │   ├── app.js                 # Hash router, shell, SSE connection, session handling
│   │   ├── api.js                 # Fetch client, CSRF bootstrap, API method map
│   │   ├── ui.js                  # Shared rendering, charts, modals, escaping
│   │   └── pages/                 # auth, shop, cart, checkout, orders, vendor, admin
│   └── vendor/                    # Vendored Bootstrap and Chart.js
├── templates/index.html           # SPA shell served by Express
├── test/api.test.js               # Integration tests against a throwaway DB
├── docs/                          # ERD, SRS, API reference, archived legacy prototype
├── database_seed.sql              # Standalone SQLite schema + demo data snapshot
├── .env.example                   # Placeholder-only environment template
├── .gitignore
├── package.json
└── README.md
```

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Create local configuration (never commit .env)
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux

# 3. Generate a CSRF secret and put it in .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 4. Seed the demo database
npm run seed

# 5. Start the server
npm start
```

Open <http://localhost:3000>. The default port is `3000`; override it with `PORT` in `.env`.

The server automatically creates the schema on first open. `npm run seed` is the recommended way to reset the database; `database_seed.sql` is a portable snapshot for SQLite tooling.

## Demo accounts

All demo accounts use the password **`demo1234`**.

| Role | Email | Workspace |
| --- | --- | --- |
| Admin | `admin@demo.com` | Platform overview, vendors, users, orders, audit log |
| Vendor | `vendor@demo.com` | Green Valley Supply |
| Vendor | `vendor2@demo.com` | Harvest Tools Co. |
| Vendor | `vendor3@demo.com` | TerraGrow Solutions |
| Vendor | `vendor4@demo.com` | PackNest Industrial |
| Customer | `customer@demo.com` | Acme Retail Co. |
| Customer | `customer2@demo.com` … `customer6@demo.com` | Additional buyer accounts |

Every seeded account has notifications, each vendor has products and orders, and every buyer has a demo cart with stocked items.

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the production-style server on `PORT` (default `3000`). |
| `npm run dev` | Start with `node --watch` for backend development. |
| `npm run seed` | Delete the active SQLite file, recreate the schema, and load deterministic demo data. |
| `npm run db:status` | Print the active database path and row counts. |
| `npm test` | Run the API integration suite against a temporary database. |

The CLI also supports `node backend/manage.js reset` to create an empty schema and `node backend/manage.js help` for usage.

## Feature tour

### Customer

- Browse products with text search, category/vendor facets, price range, rating, stock, sort, and pagination.
- View product detail pages with rating distribution, verified-buyer reviews, and related products.
- Add to a persistent cart, change quantities, remove items, and see per-vendor shipping.
- Check out with shipping details and payment method. Multi-vendor carts split into separate vendor orders.
- Track order history, inspect order events, and cancel a pending order (stock is restored).
- Receive in-app notifications; new notifications arrive over SSE.

### Vendor

- Dashboard KPIs: revenue, orders, units, low-stock alerts, and recent orders.
- Product catalog CRUD with image URL validation, SKU uniqueness, status, and stock movement records.
- Inventory view with low/out-of-stock filters and manual restock/adjustment.
- Order queue with allowed status transitions (`pending → processing → shipped → completed`, cancellation where allowed).
- Analytics with async Chart.js visualizations for 7/30/90-day or 12-month windows.
- Profile management and vendor-scoped notifications.

### Administrator

- Platform GMV/order/vendor/customer KPIs and a 14-day revenue chart.
- Vendor directory with approval, reactivation, and suspension.
- User directory with role, company, order count, and vendor association.
- Platform-wide order inspection.
- Security audit log with action/actor/IP/status filtering and summary KPIs.

## Security controls

- **Passwords** — PBKDF2-SHA256, 310,000 iterations, per-user random salt, constant-time verification.
- **Sessions** — random 256-bit tokens stored as SHA-256 hashes in SQLite; `HttpOnly`, `SameSite=Lax` cookies; 7-day expiry; logout deletes the server-side row.
- **CSRF** — signed double-submit cookie (`viridian_csrf`) plus `X-CSRF-Token` header. Authenticated tokens are bound to the session row and compared in constant time. Unsafe methods are rejected with `403`.
- **RBAC** — `customer`, `vendor`, and `admin` roles are enforced server-side. The SPA redirects unauthenticated users to `#/login` and renders a 403 state for cross-role access.
- **Input validation** — shared server-side validators enforce required fields, lengths, enums, integer bounds, money bounds, and safe image URLs; the SPA mirrors constraints with HTML5 validation and inline field errors.
- **SQL injection** — all user-influenced queries use prepared statements and bound parameters; dynamic `IN` lists are generated from placeholders only.
- **XSS** — API data is escaped with `escapeHtml` before insertion into HTML; image and internal links are sanitized; CSP blocks inline scripts and event handlers.
- **Headers** — CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and cross-origin mutation checks.
- **Rate limiting** — all `/api` routes share a fixed-window IP limit; vendor/admin mutations have a separate stricter user/IP limit.
- **Audit logging** — login, registration, logout, vendor status changes, product changes, inventory adjustments, order status changes, and profile updates are recorded with actor, IP, method, path, status, and metadata.

## Advanced feature 1 — rate limiting + audit logging

Rate limiting is implemented in `backend/app/middleware/rateLimit.js` and wired in `backend/app/app.js`. Every API response includes standard headers:

```text
RateLimit-Limit: 600
RateLimit-Remaining: 599
RateLimit-Reset: 60
```

When the limit is exceeded the API returns `429` with `Retry-After` and code `RATE_LIMITED`.

Sensitive mutations pass through `auditLog()` (`backend/app/middleware/audit.js`), which writes to the `audit_logs` table after the response finishes. This captures both successful and failed attempts. Admins can query the trail at `GET /api/admin/audit-logs` or view it in the **Security log** page.

## Advanced feature 2 — real-time notifications (SSE)

`GET /api/notifications/stream` keeps a `text/event-stream` connection open for the authenticated user. Notifications created by checkout, order status changes, cancellations, and vendor status updates are published only **after** the surrounding database transaction commits. The browser's `EventSource` updates the notification badge and shows a toast immediately; it reconnects automatically if the connection drops.

The implementation is intentionally in-process (`backend/app/services/notifications.js`). It is ideal for a single Node process; a multi-instance deployment would replace the subscriber map with Redis pub/sub or a message broker.

## Database

- Schema: `backend/app/db/schema.sql`.
- Seed logic: `backend/app/db/seed.js` (deterministic random seed for repeatable demos).
- Portable snapshot: `database_seed.sql` (drops/recreates tables, applies the schema, inserts demo rows).
- Default path: `data/viridian-exchange.db`; override with `DB_PATH`.
- WAL mode, foreign keys, and a 5-second busy timeout are enabled on open.
- Ratings are derived through the `product_ratings` and `vendor_ratings` views; order totals are derived from `order_items`, so aggregate values are not duplicated in base tables.
- The schema is in third normal form. Historical order facts (unit price, shipping address, shipping fee) are stored as immutable transaction snapshots by design.

See [docs/ERD.md](docs/ERD.md) for the entity diagram and normalization notes.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | Environment label. |
| `PORT` | `3000` | HTTP port. |
| `DB_PATH` | `data/viridian-exchange.db` | SQLite file path, relative to the repo root or absolute. |
| `CSRF_SECRET` | dev fallback | HMAC secret for CSRF signatures. **Set a strong value in production.** |
| `COOKIE_SECURE` | `false` | Set to `true` when serving over HTTPS. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | General API rate-limit window. |
| `RATE_LIMIT_MAX` | `600` | General API requests allowed per window. |
| `SENSITIVE_RATE_LIMIT_MAX` | `180` | Vendor/admin mutation requests allowed per window. |
| `SSE_HEARTBEAT_MS` | `25000` | SSE keep-alive interval. |

`.env.example` contains placeholders only. Never commit `.env`, database files, or secrets.

## Testing

```bash
npm test
```

The suite creates a temporary SQLite database, seeds it, starts the Express app on an ephemeral port, and verifies:

- health/security/rate-limit headers;
- anonymous and cross-role access rejection;
- CSRF enforcement;
- catalog filtering/facets and injection-safe search;
- persistent cart, multi-vendor checkout, stock decrements, order detail, and cancellation restock;
- vendor inventory, order transitions, analytics, and customer notifications;
- admin governance, audit-log filtering, and actor/IP capture;
- SSE delivery of a committed notification;
- rate-limiter rejection behavior;
- server-side validation errors.

The developer database is not touched by the test suite.

## Documentation

- [Software Requirements Specification](docs/SRS.md)
- [Entity-Relationship Diagram and data notes](docs/ERD.md)
- [API reference](docs/API.md)
- `docs/legacy-prototype/` — archived original static prototype, kept for provenance and **not** served by the Express app.

## Operational notes and limitations

- Rate-limit counters and SSE subscribers are in memory; run a single application instance or add a shared store/broker for horizontal scaling.
- SQLite is appropriate for this project's single-node deployment. WAL mode allows concurrent readers while writes are serialized.
- Checkout is synchronous inside `withTransaction()`; async callbacks are rejected deliberately.
- Demo data is deterministic but timestamps are relative to the seed date, so charts always show recent activity.
- Email delivery, payment gateway integration, and file uploads are out of scope; image fields accept validated local paths or HTTPS URLs.
- This is an academic/demo project. Review the security configuration before exposing it to the public internet.
