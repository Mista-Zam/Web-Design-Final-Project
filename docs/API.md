# Viridian Exchange API

The Django implementation preserves the same-origin JSON API used by the existing SPA. Routes have no trailing slash. JSON errors use `{ "error": "…", "code": "…", "details": null|object }`.

## Authentication, cookies, and errors

The session cookie is `viridian_session` (HttpOnly, SameSite=Lax, seven-day lifetime); Django stores its session server-side. The readable CSRF cookie is `viridian_csrf`. Fetch `GET /api/auth/csrf` for `{ "csrfToken": "…" }` and send that value in `X-CSRF-Token` on POST, PATCH, and DELETE requests. Django rotates the CSRF token at login. Cookies are Secure when `DJANGO_DEBUG=false`.

Common errors:

| Status | Codes | Meaning |
|---|---|---|
| 400 | `INVALID_JSON` | Request body is malformed JSON. |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Sign-in required or credentials invalid. |
| 403 | `FORBIDDEN`, `VENDOR_INACTIVE`, `CSRF_INVALID` | Role, vendor status, or CSRF check rejected the request. |
| 404 | `NOT_FOUND`, `PRODUCT_UNAVAILABLE` | Resource is missing or not visible to this user. |
| 409 | `EMAIL_EXISTS`, `SKU_EXISTS`, `INSUFFICIENT_STOCK`, `STOCK_CONFLICT`, `INVALID_TRANSITION` | Unique or workflow conflict. |
| 422 | `VALIDATION_ERROR`, `MOQ`, `NEGATIVE_STOCK` | Request data failed validation. |
| 429 | `RATE_LIMITED` | Request limit reached; `Retry-After` is included. |
| 500 | `SERVER_ERROR` | Unexpected server error; details are not exposed. |

## Endpoint catalog

`Public` means no login; `Customer`, `Vendor`, and `Admin` require that role. Vendor routes additionally require an active vendor. Ownership checks apply to customer carts/orders and vendor products/orders.

| Method | Path | Auth | Request | Success |
|---|---|---|---|---|
| GET | `/api/health` | Public | — | `{ok, service, time}` |
| GET | `/api/auth/csrf` | Public | — | `{csrfToken}` |
| GET | `/api/auth/me` | Public | — | `{user, vendor, cartCount, unreadNotifications}`; anonymous user is null. |
| POST | `/api/auth/register` | Public | `{name,email,password,role,companyName?,vendorName?,vendorLocation?}` | `201` auth payload; creates a customer cart or vendor profile and starts a session. |
| POST | `/api/auth/login` | Public | `{email,password}` | Auth payload and session cookie. |
| POST | `/api/auth/logout` | Any | `{}` | `{ok:true}` and cleared session cookie. |
| PATCH | `/api/auth/profile` | Any signed-in user | `{name,companyName?,phone?}` | Updated auth payload. |
| GET | `/api/categories` | Public | — | `{categories:[{id,name,slug,icon,description,productCount}]}` |
| GET | `/api/vendors` | Public | — | `{vendors:[vendor...]}` |
| GET | `/api/vendors/:slug` | Public | — | `{vendor,products,categories}` |
| GET | `/api/products` | Public | `q,category,vendor,minPrice,maxPrice,minRating,inStock,sort,page,limit` query parameters | `{items,pagination,facets}`. Price parameters use major currency units; response prices are cents. |
| GET | `/api/products/:id` | Public | — | `{product,reviews,ratingCounts,canReview,reviewOrderId,related}` |
| POST | `/api/products/:id/reviews` | Customer | `{rating,title?,body}` | `201 {id,message}`; requires a completed order containing the product. |
| GET | `/api/cart` | Customer | — | `{cart:{id,groups,summary}}`; groups are vendor-specific. |
| POST | `/api/cart/items` | Customer | `{productId,quantity?}` | `201 {cart}` |
| PATCH | `/api/cart/items/:id` | Customer | `{quantity}` | `{cart}` |
| DELETE | `/api/cart/items/:id` | Customer | — | `{cart}` |
| DELETE | `/api/cart` | Customer | — | `{cart}` with no lines. |
| POST | `/api/orders` | Customer | `{shippingName,shippingPhone,shippingAddress,shippingCity,shippingProvince,shippingPostalCode,paymentMethod?,notes?}` | `201 {message,orders}`; one order per vendor, all-or-nothing. |
| GET | `/api/orders` | Customer | Optional `status` query | `{orders}` for the signed-in customer. |
| GET | `/api/orders/:id` | Customer | — | `{order,events}`; customer scoped. |
| POST | `/api/orders/:id/cancel` | Customer | `{}` | `{message,order}`; pending orders only; stock restored once. |
| GET | `/api/vendor/overview` | Vendor | — | `{vendor,kpis,revenueSeries,recentOrders,lowStockProducts,topProducts}` |
| GET | `/api/vendor/products` | Vendor | Optional `q,status` query | `{products,categories}` |
| POST | `/api/vendor/products` | Vendor | `{categoryId,name,sku,price,compareAt?,stock?,lowStockThreshold?,minOrderQty?,unit?,description?,imageUrl?,status?}` | `201 {product,message}` |
| PATCH | `/api/vendor/products/:id` | Vendor | Any supported product fields | `{product,message}`; vendor scoped. |
| DELETE | `/api/vendor/products/:id` | Vendor | — | `{message,product}`; archives product. |
| GET | `/api/vendor/inventory` | Vendor | Optional `filter,q` query | `{products,summary,movements}` |
| POST | `/api/vendor/inventory/:id/adjust` | Vendor | `{delta,note?}` | `{message,product}`; nonzero adjustment; stock cannot become negative. |
| GET | `/api/vendor/orders` | Vendor | Optional `status,q` | `{orders,counts}`; vendor scoped. |
| GET | `/api/vendor/orders/:id` | Vendor | — | `{order,events}`; vendor scoped. |
| PATCH | `/api/vendor/orders/:id/status` | Vendor | `{status,note?}` | `{message,order}`; allowed transitions only. |
| GET | `/api/vendor/analytics` | Vendor | `range=7d\|30d\|90d\|12m` | `{range,granularity,series,totals,topProducts,categories,statusBreakdown}` |
| GET | `/api/vendor/profile` | Vendor | — | `{vendor}` |
| PATCH | `/api/vendor/profile` | Vendor | `{name?,description?,location?,logoUrl?}` | `{vendor,message}` |
| GET | `/api/admin/overview` | Admin | — | `{kpis,revenueSeries,topVendors,recentOrders}` |
| GET | `/api/admin/vendors` | Admin | — | `{vendors}` including 30-day order/revenue metrics. |
| PATCH | `/api/admin/vendors/:id/status` | Admin | `{status:active\|pending\|suspended}` | `{vendor,message}`; vendor is notified and action audited. |
| GET | `/api/admin/users` | Admin | — | `{users}` with order/vendor counts. |
| GET | `/api/admin/orders` | Admin | Optional `status` | `{orders}` platform-wide. |
| GET | `/api/admin/audit-logs` | Admin | Optional `limit,q,action` | `{logs,summary,pagination}`. |
| GET | `/api/notifications` | Signed-in user | — | `{notifications,unread}`; latest 30, user scoped. |
| PATCH | `/api/notifications/:id/read` | Signed-in user | — | `{ok:true}`; user scoped. |
| POST | `/api/notifications/read-all` | Signed-in user | `{}` | `{ok:true}`; user scoped. |
| GET | `/api/notifications/stream` | Signed-in user | `Accept: text/event-stream` | SSE `ready` then `notification` events, retry hint and keep-alive comments. |

## API response conventions

User fields use camelCase: `companyName`, `createdAt`, `cartCount`, and `unreadNotifications`. Products retain integer `priceCents` and `compareAtCents`. Order responses retain `subtotalCents`, `shippingCents`, `totalCents`, item price snapshots, shipping snapshots, and event history. Catalog pagination is bounded to 48 items per page; vendor/admin order lists are bounded to 100 and audit logs to 200.

Order status transitions are `pending → processing|cancelled`, `processing → shipped|cancelled`, and `shipped → completed`. Completed and cancelled orders are terminal. Checkout recalculates the cart under row locks, creates separate vendor orders, snapshots current unit prices, applies per-vendor shipping (free at ₱5,000 subtotal; otherwise ₱250), decrements stock, records movements/events, and clears cart lines in one database transaction.

SSE event format:

```text
retry: 5000

event: ready
data: {"connectedAt":"…"}

event: notification
data: {"id":1,"type":"order","title":"…","message":"…","link":"…","isRead":false,"createdAt":"…"}
```

The current subscriber registry and rate-limit counters are process-local. Run one application worker for this implementation. Multi-worker delivery requires a shared event broker and shared cache.
