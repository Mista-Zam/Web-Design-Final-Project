# Viridian Exchange

Viridian Exchange is a multi-vendor B2B marketplace for agricultural supplies. The repository contains a Django 5.2 + PostgreSQL target implementation alongside the original Express + SQLite application, which remains available as a fallback while feature parity and production data are verified.

## Project Information

- **Project:** Viridian Exchange
- **Developers:** Zaldy Mar C. Ybañez and Divine Angela E. Bacol
- **Section:** 4/BSCS/A
- **Subject:** ICT-07 — Web Design and Development
- **Project Link:** https://viridian-exchange.onrender.com/

## Technology and Features

### Technology Stack

- **Backend:** Python 3.14, Django 5.2 LTS, Django ORM and migrations.
- **Database:** PostgreSQL. For schema and API development without PostgreSQL, Django falls back to a separate `data/viridian-django.sqlite3` file. It never opens or modifies the original Express database.
- **Frontend:** HTML5, CSS3, Bootstrap 5, vanilla JavaScript ES modules, Fetch API and Chart.js.
- **Development:** Python virtual environment, Dotenv and environment-based configuration.

### Core Features

- Multi-vendor agricultural supplies marketplace.
- Product catalog, categories, search and filtering.
- Customer, vendor and administrator workspaces.
- Persistent shopping carts.
- Multi-vendor checkout.
- Order management and status workflows.
- Inventory management and stock movement history.
- Product reviews and ratings.
- Customer, vendor and administrator dashboards.
- Notifications and real-time updates.
- Audit logging and rate limiting.

### Security Features

- Django authentication and password hashing.
- Database-backed session management.
- CSRF protection.
- Server-side role-based access control.
- Resource ownership validation.
- ORM-based database queries.
- Request validation and secure response headers.
- Environment-based secret management.
- Rate limiting and audit logging.

## Project Layout

```text
config/                  Django settings, URLs, ASGI and WSGI entrypoints
apps/accounts/           Custom user, authentication, legacy password bridge
apps/vendors/             Vendor operations and analytics
apps/products/            Categories, products, reviews and stock movements
apps/carts/               Persistent customer carts
apps/orders/              Orders, checkout transactions and events
apps/notifications/       Persistent notifications and in-process SSE
apps/audit/               Audit records, middleware and admin API
apps/core/                Shared JSON API helpers, health, tests and commands
templates/index.html      Preserved SPA shell
static/                   CSS, JavaScript, Bootstrap, Chart.js and media
backend/                  Original Express + SQLite implementation (fallback)
docs/                     API, ERD, SRS and migration notes
```

## Database Design

The Django implementation uses the Django ORM with PostgreSQL as its target relational database.

The main entities include:

- Users
- Vendors
- Categories
- Products
- Carts and cart items
- Orders and order items
- Order events
- Stock movements
- Reviews
- Notifications
- Audit logs

The database design maintains primary keys, foreign-key relationships, uniqueness constraints, indexes and referential integrity.

Historical order information, including item prices and shipping details, is preserved through order snapshots rather than relying on changing product or vendor records.

## Local Setup

Create and activate a Python virtual environment, then install `requirements.txt`. Copy `.env.example` to `.env`, replace the example secret and database credentials, and create an empty local PostgreSQL database.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_demo_environment
.\.venv\Scripts\python.exe -m uvicorn config.asgi:application --host 127.0.0.1 --port 8000 --workers 1
```

Set `DATABASE_URL` in `.env` to your PostgreSQL connection string before migrating. If it is blank or absent, Django uses the isolated SQLite development database noted above.

`DJANGO_DEBUG=true` is intended for local development only.

### Demo Accounts

The development demonstration accounts are:

| Role | Email | Password |
|---|---|---|
| Administrator | admin@demo.com | demo1234 |
| Vendor | vendor@demo.com | demo1234 |
| Customer | customer@demo.com | demo1234 |

The seeders `seed_demo_accounts`, `seed_marketplace`, and `seed_demo_environment` are repeatable and preserve pre-existing accounts and rows.

Demo credentials are for development and academic demonstration only. Never use them in production.

## Existing Data and SQLite Import

The Django seeders create new development data; they do not migrate the existing Express data.

The local SQLite file and its WAL files remain untouched. The authoritative production data source has not been confirmed, so the importer is not run automatically.

After confirming the source and preparing an empty PostgreSQL target, create a consistent SQLite snapshot using SQLite's online backup API, which includes committed WAL state, and invoke:

```powershell
.\.venv\Scripts\python.exe manage.py import_sqlite_snapshot C:\path\to\confirmed-snapshot.db
```

The command opens the source read-only, takes an in-memory consistent backup, refuses a non-empty target, preserves record IDs and legacy password hashes, archives old session rows without authenticating them, and validates counts, foreign keys and order line totals.

A successful import does not preserve old browser sessions; users must sign in again.

The importer has not been run against the project database.

## Testing and Quality Assurance

The Django implementation includes tests for authentication, authorization, API behavior, marketplace workflows, inventory, orders, notifications and data integrity.

Run the following checks:

```powershell
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv\Scripts\python.exe manage.py test apps.core.tests
```

Tests should use PostgreSQL in the final verification environment, especially for checkout row locking and concurrent stock updates.

In the current environment, tests run against Django's isolated SQLite test database; PostgreSQL-specific coverage is skipped when PostgreSQL is unavailable.

## API and Application Behavior

The Django backend preserves the `/api` paths and JSON field names used by `static/js/api.js`. The existing SPA shell and frontend assets are retained.

Refer to the project documentation:

- [API Reference](docs/API.md)
- [Entity Relationship Diagram](docs/ERD.md)
- [Software Requirements Specification](docs/SRS.md)

Checkout locks product rows in sorted order inside `transaction.atomic()`, validates availability and minimum order quantities after locking, applies guarded stock decrements, and creates all vendor orders and related records in one transaction.

Notifications use `transaction.on_commit()` and user-scoped in-process subscriber queues.

For multiple workers or instances, a shared event broker is required. Notification delivery and rate-limit counters are process-local in the current implementation.

## Render Deployment Preparation

The project includes `build.sh` for installing Python dependencies and collecting static files.

Configure a Render web service with the Python runtime specified in `.python-version` and the following environment variables:

- `DATABASE_URL`
- `DJANGO_SECRET_KEY`
- `DJANGO_DEBUG=false`
- `DJANGO_ALLOWED_HOSTS`

Use the following build command:

```bash
bash build.sh
```

Use the following start command:

```bash
python -m uvicorn config.asgi:application --host 0.0.0.0 --port $PORT --workers 1
```

Apply migrations using a controlled pre-deploy or release step:

```bash
python manage.py migrate --noinput
```

Developers:
Zaldy Mar C. Ybañez
Divine Angela E. Bacol
4/BSCS/A
