# Viridian Exchange

Viridian Exchange is a multi-vendor B2B marketplace for agricultural supplies. The repository now contains a Django 5.2 + PostgreSQL target implementation alongside the original Express + SQLite application, which remains available as a fallback while parity and production data are verified.

## Technology and features

- **Target backend:** Python 3.14, Django 5.2 LTS, Django ORM and migrations.
- **Target database:** PostgreSQL. For schema and API development without PostgreSQL, Django falls back to a separate `data/viridian-django.sqlite3` file; it never opens the original Express database.
- **Frontend:** Existing HTML shell, Bootstrap 5, CSS, vanilla ES modules, Fetch API and Chart.js.
- **Marketplace:** catalog and filters, customer/vendor/admin workspaces, persistent carts, multi-vendor checkout, order status workflows, stock movement history, verified reviews, dashboards, notifications, audit logging and rate limiting.
- **Security:** Django password/session/CSRF APIs, server-side role and ownership checks, ORM queries, request validation, secure response headers and environment-based secrets.

## Project layout

```text
config/                 Django settings, URLs, ASGI and WSGI entrypoints
apps/accounts/          Custom user, authentication, legacy password bridge
apps/vendors/           Vendor operations and analytics
apps/products/          Categories, products, reviews and stock movements
apps/carts/             Persistent customer carts
apps/orders/            Orders, checkout transactions and events
apps/notifications/     Persistent notifications and in-process SSE
apps/audit/              Audit records, middleware and admin API
apps/core/               Shared JSON API helpers, health, tests and commands
templates/index.html     Preserved SPA shell
static/                  Preserved CSS, JavaScript, Bootstrap, Chart.js and media
backend/                  Original Express + SQLite implementation (fallback)
docs/                     API, ERD, SRS and migration notes
```

## Local setup

Create and activate a Python virtual environment, then install `requirements.txt`. Copy `.env.example` to `.env`, replace the example secret and database credentials, and create an empty local PostgreSQL database. The original SQLite database is not used by Django.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_demo_environment
.\.venv\Scripts\python.exe -m uvicorn config.asgi:application --host 127.0.0.1 --port 8000 --workers 1
```

Set `DATABASE_URL` in `.env` to your PostgreSQL connection string before migrating. If it is blank or absent, Django uses the isolated SQLite development database noted above. `DJANGO_DEBUG=true` is for local development only.

Development demo accounts are `admin@demo.com`, `vendor@demo.com`, and `customer@demo.com`; all newly created demo accounts use `demo1234`. `seed_demo_accounts`, `seed_marketplace`, and `seed_demo_environment` are repeatable and preserve pre-existing accounts and rows. Demo credentials must not be used in production.

To execute only one seeder:

```powershell
.\.venv\Scripts\python.exe manage.py seed_demo_accounts
.\.venv\Scripts\python.exe manage.py seed_marketplace
```

## Existing data and SQLite import

The Django seeders create new development data; they do not migrate the existing Express data. The local SQLite file and its WAL files remain untouched. The authoritative production source has not been confirmed, so the importer is not run automatically.

After confirming the source and preparing an empty PostgreSQL target, create a consistent SQLite snapshot (SQLite's online backup API includes committed WAL state) and invoke:

```powershell
.\.venv\Scripts\python.exe manage.py import_sqlite_snapshot C:\path\to\confirmed-snapshot.db
```

The command opens the source read-only, takes an in-memory consistent backup, refuses a non-empty target, preserves record IDs and legacy password hashes, archives old session rows without authenticating them, and validates counts, foreign keys, and order line totals. A successful import does not preserve old browser sessions; users sign in again. The command has not been run against the project database.

## Testing and checks

```powershell
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv\Scripts\python.exe manage.py test apps.core.tests
```

Tests should use PostgreSQL in the final verification environment, especially for checkout row locking and concurrent stock updates. In the current environment, tests run against Django's isolated SQLite test database; PostgreSQL-specific coverage is skipped when PostgreSQL is unavailable.

## API and application behavior

The Django backend keeps the `/api` paths and JSON field names used by `static/js/api.js`. The SPA shell and assets remain the existing files. See [API reference](docs/API.md), [ERD](docs/ERD.md), and [SRS](docs/SRS.md).

Checkout locks product rows in sorted order inside `transaction.atomic()`, validates availability and MOQ after locking, applies guarded stock decrements, and creates all vendor orders and related records in one transaction. Notifications use `transaction.on_commit()` and user-scoped in-process subscriber queues. For multiple workers or instances, use a shared event broker; delivery and rate counters are process-local today.

## Render preparation

`build.sh` installs Python dependencies and collects static files. Configure a Render web service with the Python runtime from `.python-version`, `DATABASE_URL`, `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, and the correct `DJANGO_ALLOWED_HOSTS`. Use `bash build.sh` as the build command and:

```text
python -m uvicorn config.asgi:application --host 0.0.0.0 --port $PORT --workers 1
```

Apply `python manage.py migrate --noinput` in a controlled pre-deploy/release step. Keep one worker while SSE uses in-process subscribers; use a shared broker before increasing workers. Collect static assets during build. No Render service settings were inspected or changed, and no deployment was performed.

## Original Express fallback

The original app remains under `backend/` and retains its existing data layer and docs history. Its commands remain available: `npm start`, `npm run seed`, `npm run db:status`, and `npm test`. Do not run its destructive seed/reset commands against any SQLite data you need to preserve.
