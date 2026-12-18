# Raíz Viva — Tienda Naturista (`raiz-viva-store`)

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
├── infra/
│   ├── k8s/            # Kustomize manifests (PostgreSQL 17, NestJS API, React SPA, Traefik OWASP headers)
│   ├── argocd/         # Argo CD GitOps Application & Ingress
│   └── terraform/      # Cloudflare Zero Trust Tunnel & DNS as Code
├── .github/workflows/  # CI (tests >=80%, Trivy, Terraform validate) & GitOps ARM64 CD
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
| `pnpm test:coverage` | Runs backend Jest serially against local PostgreSQL 17, then frontend Vitest with V8. Both enforce at least 80% coverage for statements, branches, functions, and lines. |
| `pnpm dev:tunnel` | Starts an optional local quick tunnel for sandbox webhook testing. |
| `pnpm db:up` | Starts PostgreSQL 17 container via Docker Compose |
| `pnpm db:migrate` | Applies Prisma 7 migrations to PostgreSQL |
| `pnpm db:seed` | Runs idempotent `upsert` seed for the 10 Raíz Viva natural products |
| `pnpm db:reset` | Resets the database, re-applies migrations, and re-seeds |

## Live Deployment & Cloud Infrastructure (IaC)

Deployed on **Oracle Cloud Infrastructure (OCI ARM64)** running **k3s + Traefik + Argo CD (GitOps)** behind **Cloudflare Zero Trust Tunnel** (zero public ports exposed, TLS 1.3 + OWASP security headers):

- **Storefront (Frontend SPA):** [https://raizviva.giobadillo.dev](https://raizviva.giobadillo.dev)
- **Public Swagger / OpenAPI Docs:** [https://raizviva.giobadillo.dev/api/docs/](https://raizviva.giobadillo.dev/api/docs/) (OpenAPI JSON for Postman: [https://raizviva.giobadillo.dev/api/docs-json](https://raizviva.giobadillo.dev/api/docs-json))
- **API Health Check:** [https://raizviva.giobadillo.dev/api/v1/health](https://raizviva.giobadillo.dev/api/v1/health)
- **Grafana Observability (Guest Read-Only, no login required):** [https://grafana.giobadillo.dev/d/raiz-viva-overview](https://grafana.giobadillo.dev/d/raiz-viva-overview) (Loki transactional logs, Faro RUM & product analytics, Pyroscope CPU flamegraphs)
- **Argo CD GitOps UI (Guest Read-Only, no login required):** [https://argocd.giobadillo.dev](https://argocd.giobadillo.dev)

## Local Endpoints

- **Frontend SPA:** [http://localhost:5173](http://localhost:5173)
- **Backend Health Check:** [http://localhost:3000/api/v1/health](http://localhost:3000/api/v1/health)
- **Swagger / OpenAPI Docs:** [http://localhost:3000/api/docs](http://localhost:3000/api/docs)

## Swagger / OpenAPI Endpoints (`/api/docs`)

Open [Swagger UI](http://localhost:3000/api/docs) to explore these seven operations:

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/v1/health` | Checks API and PostgreSQL 17 connectivity. |
| `GET` | `/api/v1/products` | Lists products; supports `q`, `category`, `certification`, and `sort`. |
| `GET` | `/api/v1/products/:idOrSlug` | Retrieves a product by UUID v4 or slug. |
| `GET` | `/api/v1/checkout/acceptance` | Fetches merchant legal acceptance and personal data authorization tokens. |
| `POST` | `/api/v1/checkout` | Processes guest checkout with server-calculated COP totals and a required UUID v4 `Idempotency-Key` header. |
| `GET` | `/api/v1/transactions/:id` | Reads persisted transaction status and reconciles pending payments. |
| `POST` | `/api/v1/payments/events` | Receives signed asynchronous payment status webhooks verified with `x-event-checksum`. |

## Automated Test Suite & Coverage Report

After starting, migrating, and seeding the local PostgreSQL 17 database as shown in Quickstart, run `pnpm build && pnpm test:coverage` from the repository root. The backend HTTP suites use local PostgreSQL; payment gateway calls in the automated suites are mocked. The frontend suites use React Testing Library with mocked network requests, not a live browser-to-sandbox payment.

### Backend — Jest 30, Supertest, PostgreSQL 17

**Test Suites: 22 passed, 22 total** (including five PostgreSQL E2E suites using Supertest) · **Tests: 227 passed, 227 total**

| Metric | Measured | Covered / Total |
|--------|---------:|----------------:|
| Statements | 95.4% | 935/980 |
| Branches | 87.37% | 533/610 |
| Functions | 93.18% | 164/176 |
| Lines | 96.42% | 864/896 |

Coverage excludes test files, generated Prisma code (`src/generated/**`), bootstrap (`src/main.ts`), NestJS module wiring (`*.module.ts`), and type-only files (`*.types.ts`).

### Frontend — Vitest 5, React Testing Library, V8

**Test Files: 11 passed (11)** · **Tests: 80 passed (80)**

| Metric | Measured | Covered / Total |
|--------|---------:|----------------:|
| Statements | 86.66% | 1066/1230 |
| Branches | 84.73% | 844/996 |
| Functions | 83.6% | 255/305 |
| Lines | 86.84% | 1043/1201 |

Coverage excludes spec files and test helpers (`src/test/**`), bootstrap (`src/main.tsx`), Vite declarations (`src/vite-env.d.ts`), and copy-owned Radix wrappers (`src/components/ui/**`).

### Verified Invariants

- **Hexagonal domain purity:** the backend domain has no NestJS or Prisma imports.
- **Payment integrity:** SHA-256 transaction signatures and timing-safe verification of webhook checksums.
- **Retry behavior:** clock-injectable exponential backoff with full jitter and a 20-second checkout polling deadline.
- **Concurrent settlement:** Supertest sends two distinct checkouts for `stock = 1` and confirms both contend for the same PostgreSQL row. One checkout succeeds and the other returns `409 INSUFFICIENT_STOCK` with a persisted manual reconciliation case. Final stock is zero; the `CHECK (stock >= 0)` constraint and `SAVEPOINT` rollback protect inventory.
- **Idempotency:** replaying the same `Idempotency-Key` with the same payload returns the prior result; reusing the key with a different payload returns `409`.
- **Card-data isolation:** the browser sends raw card data directly to the payment gateway for tokenization; the application backend receives a token, and neither PAN nor CVC is persisted in Redux or `localStorage`.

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
