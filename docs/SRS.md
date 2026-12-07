# Viridian Exchange — Software Requirements Specification

## 1. Purpose and scope

Viridian Exchange is a web-based, multi-vendor B2B marketplace for agricultural inputs and supplies. It allows verified vendors to list products and manage inventory and orders, business buyers to discover products and check out across vendors, and platform administrators to govern accounts and review security activity.

This SRS records the required Viridian Exchange behavior across both the retained Express + SQLite fallback and the Django + PostgreSQL target. The target API is implemented in Django; the original implementation remains available while PostgreSQL and production-data cutover are independently verified.

### 1.1 Goals

- Provide a responsive, usable marketplace for agricultural products.
- Demonstrate a normalized relational design with transactional multi-vendor checkout.
- Enforce authentication, authorization, CSRF, input validation, and output escaping.
- Expose at least three fetch-driven features and asynchronous Chart.js reporting.
- Provide two optional advanced capabilities: API rate limiting with audit logging, and real-time notifications.

### 1.2 Out of scope

- Real payment processing or bank integration.
- Email/SMS delivery, password reset by email, and multi-factor authentication.
- File upload storage; product images are validated local paths or HTTPS URLs.
- Tax calculation, carrier integration, returns/refunds workflows, and multi-currency pricing.
- Horizontal scaling of rate-limit counters or SSE subscribers.

## 2. Actors

| Actor | Description | Primary capabilities |
| --- | --- | --- |
| Visitor | Unauthenticated user | Browse catalog, view vendors/products, register, sign in |
| Customer | Authenticated buyer | Cart, checkout, order history, cancellation, reviews, notifications |
| Vendor | Authenticated seller with a vendor profile | Catalog CRUD, inventory, order queue, analytics, profile, notifications |
| Administrator | Platform operator | KPIs, vendor governance, user directory, platform orders, audit log |
| System | Scheduled/triggered server behavior | Session expiry cleanup, stock guards, audit writes, SSE publishing |

## 3. Functional requirements

### 3.1 Authentication and accounts

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-AUTH-01 | A visitor can register as a customer or vendor. | Valid name, email, password, role, and (for vendors) vendor name/location create an account, cart or vendor profile, and session. Duplicate emails return `409`. |
| FR-AUTH-02 | A registered user can sign in with email and password. | Correct credentials create a session and return user, vendor (if any), cart count, and unread notification count. Invalid credentials return `401` without revealing which field failed. |
| FR-AUTH-03 | Passwords are stored securely. | Passwords are hashed with PBKDF2-SHA256, 310,000 iterations, a 16-byte random salt, and a 32-byte derived key. Plaintext is never stored or logged. |
| FR-AUTH-04 | Sessions persist across requests. | A random 256-bit token is stored in an `HttpOnly`, `SameSite=Lax` cookie; only its SHA-256 hash is stored in `sessions`. Sessions expire after 7 days. |
| FR-AUTH-05 | A user can sign out. | Logout deletes the server-side session row and clears the cookie. |
| FR-AUTH-06 | A user can update their profile. | Name, company, and phone are validated and persisted; the updated payload is returned. |
| FR-AUTH-07 | Repeated failed logins are throttled. | More than 12 failed attempts for the same IP + email within 15 minutes return `429`. |

### 3.2 Catalog and discovery

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-CAT-01 | Visitors can browse active products from active vendors. | `GET /api/products` returns paginated products with price, stock, rating, vendor, and category data. |
| FR-CAT-02 | Users can search and filter products. | Text search matches name, description, SKU, and vendor name. Category, vendor, price range, minimum rating, in-stock, and sort filters work together. |
| FR-CAT-03 | Users can inspect facets. | The product response includes category and vendor facets plus the global price range. |
| FR-CAT-04 | Users can view a product detail page. | Detail includes rating distribution, up to 20 recent reviews, related products, and whether the current customer is eligible to review. |
| FR-CAT-05 | Users can browse vendors. | Vendor list and vendor detail endpoints return active vendors, their products, and categories. |
| FR-CAT-06 | Verified buyers can review products. | Only a customer with a completed order containing the product may submit one review per product, with a 1–5 rating and non-empty body. |
| FR-CAT-07 | Ratings are derived. | Product/vendor ratings and review counts are calculated from reviews through views, not stored redundantly. |

### 3.3 Cart

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-CART-01 | A customer has one persistent cart. | The cart survives reloads and sign-ins and is represented by one `carts` row per customer. |
| FR-CART-02 | A customer can add products. | Product must be active, its vendor active, quantity at least the MOQ, and total quantity must not exceed stock. |
| FR-CART-03 | A customer can update quantities. | Quantity is revalidated against MOQ and current stock. |
| FR-CART-04 | A customer can remove items or clear the cart. | Removing a line deletes only the authenticated customer's line; clearing removes all their cart items. |
| FR-CART-05 | Cart reads are grouped by vendor. | Each group includes line totals, shipping, total, and stock warnings; the summary includes item count, vendor count, subtotal, shipping, and total. |

### 3.4 Checkout and orders

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-ORD-01 | A customer can check out a multi-vendor cart. | Shipping name, phone, street, city, province, postal code, and payment method are validated; one order per vendor is created. |
| FR-ORD-02 | Checkout is atomic. | All orders, stock decrements, line items, movements, events, notifications, and cart deletions commit together or roll back together. |
| FR-ORD-03 | Stock cannot be oversold. | Each decrement uses a guarded update; a conflict aborts the entire checkout with `409` and no partial orders. |
| FR-ORD-04 | Shipping is calculated per vendor order. | Orders with a subtotal of at least ₱5,000 ship free; otherwise ₱250 is added. |
| FR-ORD-05 | A customer can list and inspect their orders. | The list is customer-scoped; detail includes line items and order events. |
| FR-ORD-06 | A customer can cancel a pending order. | Only `pending` orders can be cancelled; stock is restored and a cancellation event is written. |
| FR-ORD-07 | Vendors can advance order status. | Allowed transitions are `pending → processing|cancelled`, `processing → shipped|cancelled`, `shipped → completed`; invalid transitions return `409`. |
| FR-ORD-08 | Status changes notify the buyer. | Each vendor status change creates a customer notification and an audit entry. |
| FR-ORD-09 | Totals are derived. | Subtotal and total are computed from `order_items` and `orders.shipping_cents`; they are not duplicated on the order row. |

### 3.5 Vendor workspace

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-VEN-01 | Vendors see a dashboard. | 30-day revenue, order count, units, pending orders, low-stock count, recent orders, and low-stock products are returned. |
| FR-VEN-02 | Vendors manage their own products. | Create/update/archive are vendor-scoped; SKU uniqueness, category existence, money, stock, MOQ, unit, status, and image URL are validated. |
| FR-VEN-03 | Vendors manage inventory. | Inventory lists non-archived products with low/out filters, summary values, and recent stock movements. Adjustments cannot make stock negative and are recorded. |
| FR-VEN-04 | Vendors manage their order queue. | Orders are vendor-scoped; filters by status/search and status counts are returned. |
| FR-VEN-05 | Vendors see analytics. | Daily series for 7/30/90 days and monthly series for 12 months include revenue, orders, and units; top products and category mix are returned. |
| FR-VEN-06 | Vendors can update their profile. | Name, description, location, and logo URL are validated and persisted. |
| FR-VEN-07 | Suspended vendors are blocked. | A vendor whose status is not `active` receives `403 VENDOR_INACTIVE` on vendor endpoints. |

### 3.6 Administration

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-ADM-01 | Admins see platform KPIs. | 30-day GMV, non-cancelled order count, vendor totals, pending vendors, customer count, 14-day series, top vendors, and recent orders are returned. |
| FR-ADM-02 | Admins manage vendor status. | Vendors can be set to `active`, `pending`, or `suspended`; the vendor is notified; the change is audited. |
| FR-ADM-03 | Admins view users. | The directory includes role, company, order count, vendor association, and join date. |
| FR-ADM-04 | Admins inspect platform orders. | Orders can be filtered by status and include customer, vendor, totals, and line items. |
| FR-ADM-05 | Admins review the audit log. | Logs can be limited (1–200), searched, and filtered by exact action; summary counts include total, failures, actors, and distinct IPs. |

### 3.7 Notifications and real-time delivery

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-NOT-01 | Users receive in-app notifications. | Notifications are stored with type, title, message, link, read flag, and timestamp. |
| FR-NOT-02 | Users can mark notifications read. | A user can mark one owned notification or all their notifications as read. |
| FR-NOT-03 | New notifications are pushed in real time. | An authenticated `GET /api/notifications/stream` SSE connection receives `ready` and `notification` events. Publishing occurs only after commit. |
| FR-NOT-04 | The SPA reacts without reloading. | The badge updates, a toast is shown, and an open notification panel refreshes when an SSE event arrives. |

### 3.8 Rate limiting and audit logging

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-SEC-01 | API traffic is rate limited. | Every `/api` response carries `RateLimit-*` headers; exceeding the window returns `429` with `Retry-After`. |
| FR-SEC-02 | Sensitive mutations have a stricter limit. | Vendor/admin routes use a separate user-or-IP bucket. |
| FR-SEC-03 | Sensitive actions are audited. | Login, registration, logout, vendor status changes, product mutations, inventory adjustments, order status changes, and profile updates write audit rows after the response. |
| FR-SEC-04 | Audit rows capture outcome. | Each row records actor, email/role, action, entity, IP, user agent, method, path, status code, bounded metadata, and timestamp. |
| FR-SEC-05 | Secrets are excluded from audit metadata. | Passwords, session tokens, and CSRF tokens are never written to `metadata`. |

## 4. Validation requirements

| Field | Rule | Error |
| --- | --- | --- |
| Email | Required, ≤254 chars, valid address shape, normalized lowercase | `422 VALIDATION_ERROR` |
| Password | 8–128 chars, at least one letter and one digit | `422 VALIDATION_ERROR` |
| Name | 2–100 chars | `422 VALIDATION_ERROR` |
| Company | Optional, ≤150 chars | `422 VALIDATION_ERROR` |
| Phone | Optional (profile) / required 7–40 chars (shipping) | `422 VALIDATION_ERROR` |
| Product name | Required, 2–180 chars | `422 VALIDATION_ERROR` |
| SKU | Required, vendor-unique | `409 SKU_EXISTS` / `422` |
| Price / compare-at | Non-negative, money converted to cents | `422 VALIDATION_ERROR` |
| Stock | Integer, never negative | `422 NEGATIVE_STOCK` |
| MOQ | Integer ≥1 | `422 VALIDATION_ERROR` |
| Image URL | Local `/static/images/...` path without `..`, or `http(s)` URL | `422 VALIDATION_ERROR` |
| Quantity | Integer within stock and MOQ | `409 INSUFFICIENT_STOCK` / `422 MOQ` |
| Order status | Must be an allowed transition | `409 INVALID_TRANSITION` |
| Payment method | `bank_transfer` or `cash_on_delivery` | `422 VALIDATION_ERROR` |
| Shipping postal code | 3–12 chars | `422 VALIDATION_ERROR` |

The SPA mirrors these rules with HTML5 constraints and inline field errors, but the server remains the authority.

## 5. Security requirements

| ID | Requirement |
| --- | --- |
| NFR-SEC-01 | Unsafe HTTP methods require a valid signed CSRF token in `X-CSRF-Token` matching the CSRF cookie and, when authenticated, the session row. |
| NFR-SEC-02 | Role checks are enforced on the server for every protected route; UI hiding is not a security boundary. |
| NFR-SEC-03 | All SQL uses prepared statements and bound parameters. |
| NFR-SEC-04 | All API-derived text is HTML-escaped before insertion into the DOM; image/link helpers sanitize URLs. |
| NFR-SEC-05 | CSP disallows inline scripts and event handlers; the SPA uses external ES modules and event listeners. |
| NFR-SEC-06 | Mutations from a different `Origin` are rejected when an Origin header is present. |
| NFR-SEC-07 | Passwords use a slow, salted KDF and constant-time comparison. |
| NFR-SEC-08 | Session and CSRF secrets are not exposed in API payloads or audit metadata. |
| NFR-SEC-09 | `.env`, database files, and secrets are git-ignored; `.env.example` contains placeholders only. |

## 6. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-01 | **Responsive UI** — Bootstrap 5 grid and custom CSS support mobile, tablet, and desktop widths. |
| NFR-02 | **Performance** — Indexed lookups for catalog, orders, notifications, and audit reads; pagination on catalog; bounded result limits elsewhere. |
| NFR-03 | **Reliability** — WAL mode, foreign keys, busy timeout, synchronous transaction helper, and atomic checkout. |
| NFR-04 | **Usability** — Loading, empty, error, and success states; toasts; accessible labels; keyboard-operable modals and controls. |
| NFR-05 | **Maintainability** — Layered backend (`config`, `db`, `middleware`, `routes`, `services`), shared UI helpers, and no build step. |
| NFR-06 | **Portability** — Node.js 22.5+ on Windows, macOS, or Linux; SQLite file path configurable. |
| NFR-07 | **Testability** — Integration suite uses a temporary database and an ephemeral port; no external services required. |
| NFR-08 | **Observability** — Structured audit rows and standard rate-limit headers support review and incident analysis. |

## 7. Key use cases

### UC-01 Multi-vendor checkout

1. Customer adds products from two vendors.
2. Customer opens checkout and submits shipping/payment details.
3. Server validates every line and groups by vendor.
4. Server creates two orders, decrements both stocks, writes movements/events/notifications, and clears the cart in one transaction.
5. Customer sees both orders and the vendor(s) receive notifications.

**Success:** `201` with one order per vendor; cart empty; stock reduced.
**Failure:** any invalid line or stock conflict returns `409` and no order/stock changes persist.

### UC-02 Vendor fulfills an order

1. Vendor opens the order queue.
2. Vendor moves a pending order to processing.
3. Server checks the transition, writes the status, event, customer notification, and audit row.
4. Customer receives the notification in-app and over SSE if connected.

### UC-03 Admin suspends a vendor

1. Admin opens vendor management.
2. Admin confirms suspension.
3. Server updates status, notifies the vendor, and writes an audit row with actor/IP/status.
4. Vendor API access is blocked until reactivated.

### UC-04 Buyer reviews a product

1. Buyer has a completed order containing the product.
2. Buyer submits a 1–5 rating and review body.
3. Server verifies eligibility, uniqueness, and content length.
4. Review is stored; product/vendor rating views reflect it immediately.

## 8. Acceptance criteria summary

- The original Express fallback starts with `npm start` after `npm install` and `npm run seed`.
- The Django app starts with `python manage.py runserver` after dependency setup and migrations.
- All demo roles can sign in and reach only their permitted workspaces.
- Catalog filtering, cart, multi-vendor checkout, vendor inventory/status updates, and admin governance work end-to-end.
- Charts render asynchronously from API data.
- CSRF rejection, RBAC rejection, validation errors, and rate-limit headers are observable.
- The original Node API suite remains available via `npm test`.
- Django tests cover migrated authentication, API, checkout, seeders, and notification dispatch; PostgreSQL concurrency checks require a PostgreSQL test service.
- No secrets or database files are committed.

## 9. Traceability

| Original requirement | Implementation |
| --- | --- |
| Vendor catalog, inventory, orders, sales charts | `routes/vendor.js`, `static/js/pages/vendor.js`, Chart.js helpers |
| Customer fetch filtering, persistent cart, checkout | `routes/catalog.js`, `routes/cart.js`, `routes/orders.js`, `static/js/pages/shop.js`, `cart.js`, `checkout.js` |
| ACID multi-vendor checkout | `withTransaction()` in `db/index.js`, grouped inserts in `routes/orders.js` |
| 3NF schema, keys, indexes, prepared statements | `db/schema.sql`, parameterized queries throughout `routes/` and `services/` |
| Custom RBAC redirect/403 | `middleware/auth.js`, `static/js/app.js`, route guards |
| Bootstrap 5 responsive layout | `templates/index.html`, `static/css/app.css` |
| At least three fetch-driven features | Catalog, cart, checkout, orders, vendor/admin dashboards |
| Dual client/server validation | HTML constraints in SPA, `services/validation.js` on server |
| Async Chart.js visualization | `ui.js` chart helpers, vendor/admin analytics pages |
| CSRF on mutations | `middleware/auth.js`, `static/js/api.js` |
| XSS escaping | `ui.js` `escapeHtml`, sanitized image/link helpers |
| PBKDF2/bcrypt passwords | PBKDF2-SHA256 in `middleware/auth.js` |
| Advanced: rate limiting + audit logging | `middleware/rateLimit.js`, `middleware/audit.js`, `audit_logs` table, admin security page |
| Advanced: real-time notifications | `services/notifications.js`, `routes/notifications.js`, `EventSource` in `static/js/app.js` |

## 10. Django + PostgreSQL implementation notes

- Domain models and migrations are in `apps/accounts`, `apps/vendors`, `apps/products`, `apps/carts`, `apps/orders`, `apps/notifications`, and `apps/audit`. `config/settings.py` selects PostgreSQL from `DATABASE_URL`; absent that variable, it uses a distinct Django development SQLite file and never the Express database.
- Django routes preserve the `/api` path/method contract and the existing `static/js/api.js` caller. See [API.md](API.md) for endpoint details.
- Checkout uses a single `transaction.atomic()` block, locks sorted product rows with `select_for_update()`, rechecks stock/MOQ, writes per-vendor orders and stock movements, and publishes notification events with `transaction.on_commit()`.
- The custom password backend verifies stored Express `pbkdf2$iterations$salt$hex` hashes and upgrades a valid password to Django's configured hash on successful login. Imported custom session rows are archived and are not accepted as Django sessions.
- Demo commands are repeatable and non-destructive. `import_sqlite_snapshot` is separate, read-only against the source, refuses a non-empty target, and must only run after confirming the authoritative database source.
- SSE notifications and the rate-limit backend are currently process-local. Keep one worker until a shared event distribution mechanism and shared cache are configured.
- Local checks applied migrations and ran Django API tests against the separate SQLite development database. PostgreSQL connectivity, PostgreSQL migrations, and database concurrency tests have not been verified in an environment with a PostgreSQL server.
