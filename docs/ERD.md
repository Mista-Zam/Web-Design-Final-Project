# Viridian Exchange — Entity-Relationship Diagram and Data Notes

## ER diagram

```mermaid
erDiagram
    USERS ||--o| VENDORS : "owns vendor account"
    USERS ||--o| CARTS : "has cart"
    USERS ||--o{ ORDERS : "places"
    USERS ||--o{ REVIEWS : "writes"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ SESSIONS : "authenticates"
    USERS ||--o{ AUDIT_LOGS : "acts in"
    USERS ||--o{ ORDER_EVENTS : "triggers"

    VENDORS ||--o{ PRODUCTS : "sells"
    VENDORS ||--o{ ORDERS : "fulfills"

    CATEGORIES ||--o{ PRODUCTS : "classifies"

    PRODUCTS ||--o{ CART_ITEMS : "appears in"
    PRODUCTS ||--o{ ORDER_ITEMS : "snapshotted in"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "tracks"
    PRODUCTS ||--o{ REVIEWS : "receives"

    CARTS ||--o{ CART_ITEMS : "contains"

    ORDERS ||--o{ ORDER_ITEMS : "contains"
    ORDERS ||--o{ ORDER_EVENTS : "history"
    ORDERS ||--o{ REVIEWS : "verifies purchase"

    USERS {
        INTEGER id PK
        TEXT email UK
        TEXT password_hash
        TEXT name
        TEXT role
        TEXT company_name
        TEXT phone
        TEXT created_at
    }

    VENDORS {
        INTEGER id PK
        INTEGER user_id FK,UK
        TEXT name
        TEXT slug UK
        TEXT description
        TEXT logo_url
        TEXT location
        TEXT status
        TEXT created_at
    }

    CATEGORIES {
        INTEGER id PK
        TEXT name UK
        TEXT slug UK
        TEXT icon
        TEXT description
    }

    PRODUCTS {
        INTEGER id PK
        INTEGER vendor_id FK
        INTEGER category_id FK
        TEXT name
        TEXT slug
        TEXT description
        TEXT sku
        INTEGER price_cents
        INTEGER compare_at_cents
        INTEGER stock
        INTEGER low_stock_threshold
        INTEGER min_order_qty
        TEXT unit
        TEXT image_url
        TEXT status
        TEXT created_at
        TEXT updated_at
    }

    STOCK_MOVEMENTS {
        INTEGER id PK
        INTEGER product_id FK
        INTEGER delta
        TEXT reason
        TEXT reference_type
        INTEGER reference_id
        TEXT note
        TEXT created_at
    }

    CARTS {
        INTEGER id PK
        INTEGER customer_id FK,UK
        TEXT updated_at
    }

    CART_ITEMS {
        INTEGER id PK
        INTEGER cart_id FK
        INTEGER product_id FK
        INTEGER quantity
        TEXT created_at
        TEXT updated_at
    }

    ORDERS {
        INTEGER id PK
        TEXT order_number UK
        INTEGER customer_id FK
        INTEGER vendor_id FK
        TEXT status
        INTEGER shipping_cents
        TEXT payment_method
        TEXT shipping_name
        TEXT shipping_phone
        TEXT shipping_address
        TEXT notes
        TEXT created_at
        TEXT updated_at
    }

    ORDER_ITEMS {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER product_id FK
        INTEGER unit_price_cents
        INTEGER quantity
    }

    ORDER_EVENTS {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER actor_id FK
        TEXT status
        TEXT note
        TEXT created_at
    }

    REVIEWS {
        INTEGER id PK
        INTEGER product_id FK
        INTEGER customer_id FK
        INTEGER order_id FK
        INTEGER rating
        TEXT title
        TEXT body
        TEXT created_at
    }

    SESSIONS {
        TEXT token_hash PK
        INTEGER user_id FK
        TEXT csrf_token
        TEXT expires_at
        TEXT created_at
    }

    NOTIFICATIONS {
        INTEGER id PK
        INTEGER user_id FK
        TEXT type
        TEXT title
        TEXT message
        TEXT link
        INTEGER is_read
        TEXT created_at
    }

    AUDIT_LOGS {
        INTEGER id PK
        INTEGER user_id FK
        TEXT actor_email
        TEXT actor_role
        TEXT action
        TEXT entity_type
        INTEGER entity_id
        TEXT ip_address
        TEXT user_agent
        TEXT method
        TEXT path
        INTEGER status_code
        TEXT metadata
        TEXT created_at
    }
```

> Mermaid relationship labels are descriptive. `USERS ||--o| VENDORS` means a user may own zero or one vendor profile; the unique constraint on `vendors.user_id` enforces the one-to-one side.

## Normalization

The schema is in **third normal form (3NF)**:

1. **1NF** — every column holds a single atomic value. There are no repeating groups: line items live in `order_items`, cart lines in `cart_items`, reviews in `reviews`, and stock changes in `stock_movements`.
2. **2NF** — every non-key attribute depends on the whole key. Junction tables (`cart_items`, `order_items`) use their own surrogate key plus a uniqueness constraint on the natural pair (`cart_id, product_id` or `order_id, product_id`).
3. **3NF** — no transitive dependencies. Vendor identity, category identity, and buyer identity are referenced by foreign keys instead of being copied into products or orders. Derived aggregates are not stored:
   - product and vendor ratings come from the `product_ratings` and `vendor_ratings` views;
   - order subtotals and totals are computed from `order_items` and `orders.shipping_cents`;
   - cart totals are computed at read time.

**Intentional historical snapshots:** `order_items.unit_price_cents`, `orders.shipping_cents`, `orders.shipping_name`, `orders.shipping_phone`, and `orders.shipping_address` are copied at checkout. These are immutable transaction facts, not redundant current-state data: a later price change or profile edit must not rewrite history.

## Keys and constraints

| Table | Primary key | Important unique / check constraints |
| --- | --- | --- |
| `users` | `id` | `email` unique, case-insensitive; `role` in `customer/vendor/admin` |
| `vendors` | `id` | `user_id` unique, `slug` unique; `status` in `pending/active/suspended` |
| `categories` | `id` | `name`, `slug` unique |
| `products` | `id` | `(vendor_id, sku)` unique; price/stock/threshold bounds; status enum |
| `stock_movements` | `id` | `delta <> 0`; reason enum |
| `carts` | `id` | `customer_id` unique |
| `cart_items` | `id` | `(cart_id, product_id)` unique; `quantity > 0` |
| `orders` | `id` | `order_number` unique; status/payment enums; non-negative shipping |
| `order_items` | `id` | `(order_id, product_id)` unique; `quantity > 0`; price non-negative |
| `order_events` | `id` | FK to order and optional actor |
| `reviews` | `id` | `(product_id, customer_id)` unique; rating 1–5 |
| `sessions` | `token_hash` | FK to user; expiry timestamp |
| `notifications` | `id` | FK to user; read flag |
| `audit_logs` | `id` | Actor FK nullable; status code required |

## Indexes

Indexes are created for foreign keys, common filters, and chronological reads:

- `vendors(status)`
- `products(vendor_id)`, `products(category_id)`, `products(status)`, `products(price_cents)`, `products(name)`
- `stock_movements(product_id, created_at DESC)`
- `cart_items(cart_id)`
- `orders(customer_id, created_at DESC)`, `orders(vendor_id, created_at DESC)`, `orders(status)`, `orders(created_at)`
- `order_items(order_id)`, `order_items(product_id)`
- `order_events(order_id, created_at)`
- `reviews(product_id, created_at DESC)`
- `sessions(user_id)`
- `notifications(user_id, is_read, created_at DESC)`
- `audit_logs(created_at DESC)`, `audit_logs(user_id, created_at DESC)`, `audit_logs(action, created_at DESC)`

## Views

```sql
product_ratings(product_id, rating, review_count)
vendor_ratings(vendor_id, rating, review_count)
```

The views aggregate `reviews` and are joined into product/vendor reads. Keeping ratings out of base tables avoids update anomalies when reviews are added or removed.

## Multi-vendor checkout transaction

`POST /api/orders` runs a single `BEGIN IMMEDIATE` transaction:

1. Load the customer's cart and join each line to its product and vendor.
2. Validate product/vendor availability, minimum order quantity, and stock for **every** line.
3. Group lines by vendor.
4. For each vendor group:
   - insert an `orders` row with a generated order number and shipping snapshot;
   - decrement product stock with a guarded `UPDATE ... WHERE stock >= ?`;
   - insert `order_items`, `stock_movements`, and the initial `order_events` row;
   - delete the consumed cart items;
   - insert a vendor notification.
5. Insert a buyer notification summarizing the checkout.
6. `COMMIT` — any failure rolls back every order, stock change, movement, event, notification, and cart deletion.

`withTransaction()` rejects async callbacks. Post-commit notification publishing is queued with `afterCommit()` so SSE subscribers never observe rows that later roll back.

## Audit log model

`audit_logs` is append-only from the application's perspective. The middleware writes after the response finishes so it can capture the final status code, including validation, permission, and CSRF failures. `metadata` stores a bounded JSON snapshot of route parameters, query parameters, and a login email when present. It does **not** store passwords, session tokens, or CSRF tokens.
