# Raíz Viva — Tienda Naturista

Full-stack e-commerce and shopping cart monorepo for **Raíz Viva**, a natural products store (*tienda naturista*), built with **React 19 + Vite + Redux Toolkit + shadcn/ui**, **NestJS + Prisma 7 + PostgreSQL 17**, and a **Clean / Hexagonal Architecture** with Railway Oriented Programming (`Result<T, E>`).

## Monorepo Architecture

```text
.
├── apps/
│   ├── backend/        # NestJS 12 API (Clean/Hexagonal: domain/, application/, infrastructure/)
│   └── frontend/       # React 19 SPA (Vite 8, Tailwind CSS v4, Redux Toolkit, shadcn/ui)
├── packages/
│   └── shared/         # @raiz-viva/shared dual CJS/ESM DTOs, Zod schemas, enums & COP constants
├── docs/
│   └── database-erd.md # Complete relational data dictionary & Mermaid ERD
└── docker-compose.yml  # Local PostgreSQL 17 Alpine database with pg_isready healthcheck
```

## Prerequisites

- **Node.js** `26.x`
- **pnpm** `12.x` (`corepack enable` or global install)
- **Docker** (Docker Desktop, OrbStack, or Colima) for PostgreSQL 17

## Quickstart

1. **Configure environment variables:**

   ```bash
   cp .env.example .env
   cp apps/backend/.env.example apps/backend/.env
   cp apps/frontend/.env.example apps/frontend/.env
   ```

   Configure your sandbox `PaymentGateway` credentials (`PAYMENT_GATEWAY_URL`, `PAYMENT_PUBLIC_KEY`, `PAYMENT_PRIVATE_KEY`, `PAYMENT_INTEGRITY_SECRET`) in `.env` and `apps/backend/.env`, and public client variables (`VITE_PAYMENT_GATEWAY_URL`, `VITE_PAYMENT_PUBLIC_KEY`) in `apps/frontend/.env`.

2. **Install workspace dependencies:**

   ```bash
   pnpm install
   ```

3. **Start PostgreSQL 17, run migrations, and seed the catalog:**

   ```bash
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   ```

4. **Run the development stack:**

   ```bash
   pnpm dev
   ```

## Developer Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Starts `@raiz-viva/shared` watch build, NestJS backend (`:3000`), and Vite frontend (`:5173`) |
| `pnpm build` | Builds `@raiz-viva/shared`, `@raiz-viva/backend`, and `@raiz-viva/frontend` |
| `pnpm test` | Runs automated test suites |
| `pnpm db:up` | Starts PostgreSQL 17 container via Docker Compose |
| `pnpm db:migrate` | Applies Prisma 7 migrations to PostgreSQL |
| `pnpm db:seed` | Runs idempotent `upsert` seed for the 10 Raíz Viva natural products |
| `pnpm db:reset` | Resets the database, re-applies migrations, and re-seeds |

## Local Endpoints

- **Frontend SPA:** [http://localhost:5173](http://localhost:5173)
- **Backend Health Check:** [http://localhost:3000/api/v1/health](http://localhost:3000/api/v1/health)
- **Swagger / OpenAPI Docs:** [http://localhost:3000/api/docs](http://localhost:3000/api/docs)

## Database Model (ERD)

All 5 normalized PostgreSQL tables use UUID v4 primary keys, integer-cent COP monetary columns, `CHECK (stock >= 0)` (`products_stock_non_negative`), and `UNIQUE` constraints on `transactions.reference` and `transactions.gateway_transaction_id`.

See the full column-level data dictionary, indexes, and constraints in [docs/database-erd.md](./docs/database-erd.md).

```mermaid
erDiagram
    products {
        uuid id PK
        string slug UK
        string name
        string category
        int price_cents
        int stock "CHECK (stock >= 0)"
    }

    customers {
        uuid id PK
        string full_name
        string email
        string phone
    }

    deliveries {
        uuid id PK
        uuid customer_id FK
        string address
        string city
        string department
        string status
    }

    transactions {
        uuid id PK
        string reference UK
        string gateway_transaction_id UK
        uuid customer_id FK
        uuid delivery_id FK,UK
        TransactionStatus status
        string currency
        int subtotal_cents
        int base_fee_cents
        int shipping_fee_cents
        int total_amount_cents
    }

    transaction_items {
        uuid id PK
        uuid transaction_id FK
        uuid product_id FK
        int quantity
        int unit_price_cents
        int line_total_cents
    }

    customers ||--o{ deliveries : "receives"
    customers ||--o{ transactions : "places"
    deliveries ||--|| transactions : "fulfills"
    transactions ||--|{ transaction_items : "contains"
    products ||--o{ transaction_items : "referenced_in"
```
