# Viridian Exchange data model

The Django ORM is the target schema and is defined by models in the domain apps. The generated `apps/*/migrations/` files are the source of PostgreSQL schema changes. The original SQLite schema remains available at `backend/app/db/schema.sql` for the Express fallback.

```mermaid
erDiagram
  USER ||--o| VENDOR : operates
  USER ||--o| CART : owns
  USER ||--o{ ORDER : places
  USER ||--o{ REVIEW : writes
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ AUDIT_LOG : acts
  CATEGORY ||--o{ PRODUCT : classifies
  VENDOR ||--o{ PRODUCT : lists
  VENDOR ||--o{ ORDER : fulfills
  CART ||--o{ CART_ITEM : contains
  PRODUCT ||--o{ CART_ITEM : selected
  ORDER ||--o{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : sold
  ORDER ||--o{ ORDER_EVENT : records
  USER ||--o{ ORDER_EVENT : performs
  PRODUCT ||--o{ STOCK_MOVEMENT : tracks
  PRODUCT ||--o{ REVIEW : receives
  ORDER ||--o{ REVIEW : verifies
  USER ||--o{ LEGACY_SESSION_RECORD : archived

  USER { bigint id PK string email UK string password string name string role }
  VENDOR { bigint id PK bigint user_id FK string slug UK string status }
  CATEGORY { bigint id PK string name UK string slug UK }
  PRODUCT { bigint id PK bigint vendor_id FK bigint category_id FK string sku int price_cents int stock string status }
  CART { bigint id PK bigint customer_id FK_UK }
  CART_ITEM { bigint id PK bigint cart_id FK bigint product_id FK int quantity }
  ORDER { bigint id PK string order_number UK bigint customer_id FK bigint vendor_id FK int shipping_cents string status }
  ORDER_ITEM { bigint id PK bigint order_id FK bigint product_id FK int unit_price_cents int quantity }
  ORDER_EVENT { bigint id PK bigint order_id FK bigint actor_id FK string status }
  STOCK_MOVEMENT { bigint id PK bigint product_id FK int delta string reason }
  REVIEW { bigint id PK bigint product_id FK bigint customer_id FK bigint order_id FK int rating }
  NOTIFICATION { bigint id PK bigint user_id FK bool is_read }
  AUDIT_LOG { bigint id PK bigint user_id FK string action int status_code json metadata }
  LEGACY_SESSION_RECORD { string token_hash PK bigint user_id FK datetime expires_at }
```

## Entities and integrity rules

- **User** is a custom Django auth model. Emails are normalized to lowercase on account creation and unique both as an exact value and through a lower-case unique constraint. `role` is restricted to `customer`, `vendor`, or `admin`.
- **Vendor** is one-to-one with its user. Slugs are unique; status is `pending`, `active`, or `suspended`.
- **Category** has unique name and slug. **Product** belongs to one vendor and category; `(vendor, sku)` is unique. Price, optional compare-at price, stock, and reorder threshold cannot be negative; MOQ is at least one.
- **Cart** is one-to-one with a customer. **CartItem** has a unique `(cart, product)` pair and positive quantity.
- **Order** belongs to a customer and vendor. It stores the shipping address/contact, shipping charge and payment method as checkout-time facts. **OrderItem** stores unit price in integer cents as a historical snapshot and has a unique `(order, product)` pair.
- **OrderEvent** records each status transition and optional actor. **StockMovement** records nonzero inventory changes and their reason/reference.
- **Review** is unique per `(product, customer)`, has a rating from one to five, and can reference the completed order that verified it.
- **Notification** records user-owned read/unread messages. **AuditLog** keeps an actor snapshot and response outcome; append-only behavior is enforced by application convention and restricted admin access.
- **LegacySessionRecord** is a non-authenticating archive for imported custom session rows. Django uses its own `django_session` table; the archived tokens are never accepted as active Django sessions.

## Normalization, derived values, and indexes

The model keeps marketplace entities and repeatable line/event/movement data in separate tables (3NF). Historical checkout facts are intentionally snapshots. Order subtotal and total are derived from `OrderItem.unit_price_cents * quantity` plus `Order.shipping_cents`. Product/vendor ratings and counts are aggregated from reviews; no mutable rating total is stored on the base entities.

Migrations create indexes for vendor/product/category lookup, product status/price/name, stock movement history, customer/vendor order history, order status/date, cart lookup, review history, notification unread sorting, and audit action/actor/time filtering. PostgreSQL migrations preserve foreign-key deletion policies and model check/unique constraints.

## Atomic multi-vendor checkout

`apps/orders/views.py` wraps checkout in `transaction.atomic()`, locks the customer's cart, then locks all products in ascending ID order with `select_for_update()`. It validates product/vendor status, minimum quantities and inventory after acquiring locks. Guarded stock decrements, per-vendor orders, immutable order items, stock movements, initial events, notification rows and cart-line deletion all commit or roll back together. Notifications publish through `transaction.on_commit()`.

Cancellation locks the order and product rows, only allows a pending order, restores stock and records cancellation movements/events within the same transaction. The transition check prevents a second cancellation from restoring stock twice.

## Existing SQLite data import

The `import_sqlite_snapshot` management command is separate from the demo seeders. It opens the specified SQLite source read-only and uses SQLite's backup API to take a consistent in-memory snapshot (including committed WAL contents). It refuses to import into a non-empty target, preserves IDs and relationships, converts timestamps/booleans/JSON metadata, archives old session rows, resets PostgreSQL sequences, checks foreign keys/counts, and reconciles order line totals. It is not run automatically; the authoritative production data source must be confirmed first.
