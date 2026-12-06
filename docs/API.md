# Viridian Exchange — API Reference

## Base URL and conventions

- Local base URL: `http://localhost:3000`
- All endpoints below are under `/api`.
- Requests and responses use JSON unless noted.
- Authenticated requests use the `viridian_session` cookie set at login.
- Unsafe methods (`POST`, `PATCH`, `DELETE`) require the `X-CSRF-Token` header.
- Errors use a consistent envelope:

```json
{
  "error": "Human-readable message.",
  "code": "MACHINE_READABLE_CODE",
  "details": { "field": "optionalField" }
}
```

`details` may be `null`. Validation failures return `422` with `code: "VALIDATION_ERROR"` and usually `details.field`.

## Authentication and CSRF

### CSRF bootstrap

The SPA calls `GET /api/auth/me` (or `GET /api/auth/csrf`) first. The server sets a readable `viridian_csrf` cookie and returns the token. Every unsafe request must send the same value in `X-CSRF-Token`.

```http
GET /api/auth/csrf HTTP/1.1
```

```json
{ "csrfToken": "raw.signature" }
```

The token is signed with `CSRF_SECRET`. For authenticated users it is also bound to the session row, so a token from another session is rejected.

### Session cookies

| Cookie | HttpOnly | Purpose |
| --- | --- | --- |
| `viridian_session` | Yes | Random session token; only its SHA-256 hash is stored server-side. |
| `viridian_csrf` | No | Signed double-submit CSRF token, readable by the SPA. |

### Auth endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Create a customer or vendor account and sign in. |
| `POST` | `/api/auth/login` | Public | Sign in with email/password. |
| `POST` | `/api/auth/logout` | Any session | Delete the session and clear the cookie. |
| `GET` | `/api/auth/me` | Public | Return the current user, vendor, cart count, and unread notifications; returns null user when anonymous. |
| `GET` | `/api/auth/csrf` | Public | Return the current CSRF token. |
| `PATCH` | `/api/auth/profile` | Authenticated | Update name, company, and phone. |

**Register request**

```json
{
  "name": "Ana Villanueva",
  "email": "ana@example.com",
  "password": "demo1234",
  "role": "customer",
  "companyName": "Acme Retail Co."
}
```

Vendor registration additionally requires `vendorName` and `vendorLocation`. Passwords must be 8–128 characters and contain at least one letter and one digit.

**Login request**

```json
{ "email": "customer@demo.com", "password": "demo1234" }
```

**Auth payload**

```json
{
  "user": {
    "id": 6,
    "email": "customer@demo.com",
    "name": "Ana Villanueva",
    "role": "customer",
    "companyName": "Acme Retail Co.",
    "phone": "+63 917 000 0000",
    "createdAt": "2026-12-04T09:00:00.000Z"
  },
  "vendor": null,
  "cartCount": 3,
  "unreadNotifications": 1
}
```

## Rate limiting

Every `/api` response includes:

```text
RateLimit-Limit: 600
RateLimit-Remaining: 599
RateLimit-Reset: 60
X-RateLimit-Limit: 600
X-RateLimit-Remaining: 599
```

When the window is exhausted:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 37
```

```json
{
  "error": "Too many API requests from this address. Please wait a moment and try again.",
  "code": "RATE_LIMITED",
  "details": { "retryAfterSeconds": 37 }
}
```

Vendor and admin routes use a separate stricter bucket keyed by authenticated user (or IP when anonymous).

## Catalog

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | Public | Categories with active product counts. |
| `GET` | `/api/vendors` | Public | Active vendors with rating and product count. |
| `GET` | `/api/vendors/:slug` | Public | Vendor profile, products, and categories. |
| `GET` | `/api/products` | Public | Search/filter/sort/paginate active products. |
| `GET` | `/api/products/:id` | Public | Product detail, reviews, rating counts, eligibility, related products. |
| `POST` | `/api/products/:id/reviews` | Customer | Submit a verified-buyer review. |

### Product query parameters

| Parameter | Example | Notes |
| --- | --- | --- |
| `q` | `organic fertilizer` | Matches name, description, SKU, vendor name. |
| `category` | `fertilizers,seeds` | Comma-separated category slugs. |
| `vendor` | `green-valley-supply` | Comma-separated vendor slugs. |
| `minPrice` / `maxPrice` | `100` / `2500` | Major currency units; converted to cents. |
| `minRating` | `4` | 0–5. |
| `inStock` | `true` | Only `stock > 0`. |
| `sort` | `featured` | `featured`, `price_asc`, `price_desc`, `rating`, `newest`, `name`. |
| `page` | `1` | Default `1`. |
| `limit` | `12` | 1–48, default `12`. |

**Response shape**

```json
{
  "items": [
    {
      "id": 2,
      "vendorId": 1,
      "vendorName": "Green Valley Supply",
      "vendorSlug": "green-valley-supply",
      "categoryId": 1,
      "categoryName": "Fertilizers",
      "categorySlug": "fertilizers",
      "name": "Premium Organic Fertilizer 50kg",
      "sku": "GVS-ORG-50",
      "priceCents": 245000,
      "stock": 34,
      "lowStockThreshold": 10,
      "minOrderQty": 1,
      "unit": "bag",
      "rating": 4.6,
      "reviewCount": 8,
      "imageUrl": "/static/images/fertilizer-hifert.jpg",
      "stockStatus": "in"
    }
  ],
  "pagination": { "page": 1, "limit": 12, "total": 31, "pages": 3 },
  "facets": {
    "categories": [{ "slug": "fertilizers", "name": "Fertilizers", "count": 6 }],
    "vendors": [{ "slug": "green-valley-supply", "name": "Green Valley Supply", "count": 8 }],
    "priceRange": { "minCents": 18000, "maxCents": 1250000 }
  }
}
```

### Review request

```json
{ "rating": 5, "title": "Consistent quality", "body": "Arrived on time and matched the specification." }
```

Only a customer with a `completed` order containing the product can review; each customer may review a product once.

## Cart

All cart routes require the `customer` role.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/cart` | Return the cart grouped by vendor. |
| `POST` | `/api/cart/items` | Add `{ productId, quantity }`. |
| `PATCH` | `/api/cart/items/:id` | Update `{ quantity }`. |
| `DELETE` | `/api/cart/items/:id` | Remove one line. |
| `DELETE` | `/api/cart` | Clear the cart. |

**Add item**

```json
{ "productId": 2, "quantity": 2 }
```

**Cart response (abridged)**

```json
{
  "cart": {
    "id": 1,
    "groups": [
      {
        "vendor": { "id": 1, "name": "Green Valley Supply", "slug": "green-valley-supply", "rating": 4.7 },
        "items": [
          {
            "id": 10,
            "productId": 2,
            "name": "Premium Organic Fertilizer 50kg",
            "sku": "GVS-ORG-50",
            "unitPriceCents": 245000,
            "quantity": 2,
            "lineTotalCents": 490000,
            "stock": 34,
            "minOrderQty": 1,
            "unit": "bag",
            "warning": null
          }
        ],
        "subtotalCents": 490000,
        "shippingCents": 25000,
        "totalCents": 515000
      }
    ],
    "summary": {
      "subtotalCents": 490000,
      "shippingCents": 25000,
      "totalCents": 515000,
      "itemCount": 2,
      "vendorCount": 1
    }
  }
}
```

## Orders

All order routes require the `customer` role.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/orders` | Check out the cart; one order per vendor. |
| `GET` | `/api/orders` | List the customer's orders; optional `status`. |
| `GET` | `/api/orders/:id` | Order detail plus event history. |
| `POST` | `/api/orders/:id/cancel` | Cancel a pending order and restore stock. |

**Checkout request**

```json
{
  "shippingName": "Ana Villanueva",
  "shippingPhone": "+63 917 555 0100",
  "shippingAddress": "123 Market Street",
  "shippingCity": "Quezon City",
  "shippingProvince": "Metro Manila",
  "shippingPostalCode": "1100",
  "paymentMethod": "bank_transfer",
  "notes": "Deliver to the rear loading bay."
}
```

`paymentMethod` is `bank_transfer` or `cash_on_delivery`.

**Checkout response**

```json
{
  "message": "Order placed successfully. 2 vendor orders created.",
  "orders": [
    {
      "id": 151,
      "orderNumber": "VRD-20261204-A1B2C3",
      "customerId": 6,
      "customerName": "Ana Villanueva",
      "vendorId": 1,
      "vendorName": "Green Valley Supply",
      "status": "pending",
      "subtotalCents": 490000,
      "shippingCents": 25000,
      "totalCents": 515000,
      "paymentMethod": "bank_transfer",
      "shippingName": "Ana Villanueva",
      "shippingPhone": "+63 917 555 0100",
      "shippingAddress": "123 Market Street, Quezon City, Metro Manila 1100",
      "notes": "Deliver to the rear loading bay.",
      "createdAt": "2026-12-04T10:00:00.000Z",
      "updatedAt": "2026-12-04T10:00:00.000Z",
      "items": [
        {
          "id": 300,
          "productId": 2,
          "productName": "Premium Organic Fertilizer 50kg",
          "sku": "GVS-ORG-50",
          "imageUrl": "/static/images/fertilizer-hifert.jpg",
          "unit": "bag",
          "unitPriceCents": 245000,
          "quantity": 2,
          "lineTotalCents": 490000,
          "currentStock": 32,
          "productStatus": "active"
        }
      ]
    }
  ]
}
```

Checkout is transactional: any unavailable product, MOQ violation, or stock conflict returns `409` and no order, stock movement, notification, or cart deletion is committed.

## Vendor workspace

All routes require an authenticated vendor whose account status is `active`. Products and orders are scoped to the authenticated vendor.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/vendor/overview` | Dashboard KPIs, recent orders, low-stock products. |
| `GET` | `/api/vendor/products` | List/search/filter the vendor's products. |
| `POST` | `/api/vendor/products` | Create a product. |
| `PATCH` | `/api/vendor/products/:id` | Update a product. |
| `DELETE` | `/api/vendor/products/:id` | Archive a product. |
| `GET` | `/api/vendor/inventory` | Inventory summary, products, recent movements. |
| `POST` | `/api/vendor/inventory/:id/adjust` | Adjust stock by `{ delta, note }`. |
| `GET` | `/api/vendor/orders` | Vendor order queue; optional `status`, `q`. |
| `GET` | `/api/vendor/orders/:id` | Order detail and events. |
| `PATCH` | `/api/vendor/orders/:id/status` | Transition status with `{ status, note }`. |
| `GET` | `/api/vendor/analytics?range=30d` | `7d`, `30d`, `90d`, or `12m` analytics. |
| `GET` | `/api/vendor/profile` | Vendor profile. |
| `PATCH` | `/api/vendor/profile` | Update vendor name, description, location, logo URL. |

**Create/update product request (create)**

```json
{
  "categoryId": 1,
  "name": "Premium Organic Fertilizer 50kg",
  "description": "Slow-release organic NPK blend.",
  "sku": "GVS-ORG-50",
  "price": 2450,
  "compareAt": 2650,
  "stock": 34,
  "lowStockThreshold": 10,
  "minOrderQty": 1,
  "unit": "bag",
  "imageUrl": "/static/images/fertilizer-hifert.jpg",
  "status": "active"
}
```

**Inventory adjustment**

```json
{ "delta": 12, "note": "Supplier delivery DR-1042" }
```

`delta` must be a non-zero integer; the resulting stock cannot be negative.

**Order status transition**

```json
{ "status": "processing", "note": "Picked and packed." }
```

Allowed transitions:

```text
pending    -> processing | cancelled
processing -> shipped    | cancelled
shipped    -> completed
completed  -> (terminal)
cancelled  -> (terminal)
```

## Administration

All routes require the `admin` role.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/admin/overview` | Platform KPIs, 14-day series, top vendors, recent orders. |
| `GET` | `/api/admin/vendors` | Vendor directory with email, 30-day orders/revenue. |
| `PATCH` | `/api/admin/vendors/:id/status` | Set `{ status: "active" \| "pending" \| "suspended" }`. |
| `GET` | `/api/admin/users` | User directory with order/vendor counts. |
| `GET` | `/api/admin/orders` | Platform orders; optional `status`. |
| `GET` | `/api/admin/audit-logs` | Audit trail with `limit`, `q`, and `action` filters. |

**Audit log query**

```http
GET /api/admin/audit-logs?limit=100&action=vendor.status.update
```

**Audit log response (abridged)**

```json
{
  "logs": [
    {
      "id": 42,
      "actorEmail": "admin@demo.com",
      "actorRole": "admin",
      "action": "vendor.status.update",
      "entityType": "vendor",
      "entityId": 1,
      "ipAddress": "127.0.0.1",
      "userAgent": "Mozilla/5.0 ...",
      "method": "PATCH",
      "path": "/api/admin/vendors/1/status",
      "statusCode": 200,
      "metadata": { "params": { "id": "1" } },
      "createdAt": "2026-12-04T10:05:00.000Z"
    }
  ],
  "summary": { "total": 42, "failures": 3, "actors": 4, "ips": 2, "returned": 1 },
  "pagination": { "limit": 100, "total": 1 }
}
```

Audited actions include:

```text
auth.register, auth.login, auth.logout,
vendor.status.update,
product.create, product.update, product.archive,
inventory.adjust,
order.status.update,
vendor.profile.update
```

## Notifications and SSE

All notification routes require authentication.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/notifications` | Latest 30 notifications plus unread count. |
| `PATCH` | `/api/notifications/:id/read` | Mark one owned notification read. |
| `POST` | `/api/notifications/read-all` | Mark all owned notifications read. |
| `GET` | `/api/notifications/stream` | Open the SSE stream. |

**List response**

```json
{
  "notifications": [
    {
      "id": 12,
      "type": "order_status",
      "title": "Order #151 is now processing",
      "message": "Your order status was updated by the vendor.",
      "link": "#/orders",
      "isRead": false,
      "createdAt": "2026-12-04T10:06:00.000Z"
    }
  ],
  "unread": 1
}
```

**SSE stream**

```http
GET /api/notifications/stream HTTP/1.1
Accept: text/event-stream
Cookie: viridian_session=...
```

```text
retry: 5000

event: ready
data: {"connectedAt":"2026-12-04T10:00:00.000Z"}

event: notification
data: {"id":13,"type":"order","title":"New order received","message":"Ana Villanueva placed order #152 (1 line item).","link":"#/vendor/orders","isRead":false,"createdAt":"2026-12-04T10:07:00.000Z"}

: keep-alive
```

Notifications are published only after the surrounding database transaction commits. The browser reconnects automatically after a drop.

## Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness response with service name and server time. |

## Status codes

| Code | Meaning |
| --- | --- |
| `200` | Success. |
| `201` | Resource created (registration, cart line, review, checkout). |
| `400` | Bad request, empty cart, or malformed JSON. |
| `401` | Not authenticated / invalid credentials. |
| `403` | Forbidden role, inactive vendor, CSRF failure, or blocked origin. |
| `404` | Resource not found or not owned by the caller. |
| `409` | Conflict: duplicate email/SKU, stock conflict, invalid transition, or constraint. |
| `422` | Validation failure. |
| `429` | Rate limit or repeated login attempts. |
| `500` | Unexpected server error. |

## RBAC matrix

| Capability | Visitor | Customer | Vendor | Admin |
| --- | :---: | :---: | :---: | :---: |
| Browse catalog / vendors / products | ✅ | ✅ | ✅ | ✅ |
| Register / sign in | ✅ | — | — | — |
| Cart and checkout | — | ✅ | — | — |
| Own orders / cancel pending | — | ✅ | — | — |
| Submit verified review | — | ✅ | — | — |
| Vendor dashboard, products, inventory, orders, analytics | — | — | ✅ | — |
| Admin overview, vendors, users, platform orders, audit log | — | — | — | ✅ |
| Notifications | — | ✅ | ✅ | ✅ |
