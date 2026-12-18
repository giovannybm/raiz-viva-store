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
| `pnpm obs:up` | Starts local Grafana observability stack (`Grafana :3001`, `Prometheus`, `Loki`, `Pyroscope`, `Alloy`) |
| `pnpm obs:down` | Stops local Grafana observability stack |

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend SPA** | React 19, TypeScript 5.9, Vite 8, Tailwind CSS v4, shadcn/ui (Radix), Redux Toolkit, React Hook Form, React Router, Sonner |
| **Backend API** | NestJS 12 (Clean / Hexagonal Architecture + Railway Oriented Programming `Result<T, E>`), Prisma 7 (`@prisma/adapter-pg`), `class-validator`, Helmet, Swagger/OpenAPI |
| **Database** | PostgreSQL 17 Alpine (UUID v4 PKs, integer-cent COP amounts, `CHECK (stock >= 0)`, atomic row-level stock settlement) |
| **Shared Contracts** | `@raiz-viva/shared` dual CJS/ESM workspace package (Zod v4 schemas, DTOs, COP fee/shipping constants) |
| **Testing & Quality** | Jest 30 + Supertest (PostgreSQL 17 E2E + concurrency race tests), Vitest 5 + React Testing Library + V8 coverage (`>= 80%` enforced) |
| **Cloud & IaC** | Oracle Cloud Infrastructure (OCI ARM64), k3s, Traefik (OWASP security headers), Argo CD (GitOps), Terraform (`cloudflare` provider), Docker multi-stage ARM64 |
| **CI/CD & Security** | GitHub Actions (`ubuntu-24.04-arm` native builds, GHCR, Trivy image scan, Terraform validate, automated `D-17` hygiene), Cloudflare Zero Trust Tunnel (0 public ports) |
| **Observability** | Grafana 11.6, Prometheus (HTTP RED metrics, k3s metrics, and alert rules), kube-state-metrics, Grafana Loki (structured PCI-safe JSON logs), Grafana Alloy + Faro Web SDK (RUM, Web Vitals, product funnel analytics, React `ErrorBoundary`), Grafana Pyroscope (continuous wall-time and heap profiling) |

## Application Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (React 19 SPA — Mobile-First)"]
        UI["Catalog / Detail / Cart / 3-Step Checkout Modal"]
        Redux["Redux Toolkit Store\n(cartSlice + checkoutSlice)\nPCI-safe localStorage"]
        Faro["Grafana Faro Web SDK\n+ ErrorBoundary"]
        UI --> Redux
        UI --> Faro
    end

    Gateway["Sandbox Payment Gateway\n(Direct Card Tokenization\n& Transaction API)"]

    subgraph API["NestJS 12 Backend (Clean / Hexagonal + ROP)"]
        Ctrl["HTTP Controllers\n+ ValidationPipe\n+ RequestLoggingInterceptor"]
        UC["Application Use Cases\n(ProcessCheckout, SettleTransaction,\nHandlePaymentWebhook, Backoff)"]
        Domain["Pure Domain Layer\n(Result<T,E>, Money VO, Ports)\nZero NestJS / Prisma imports"]
        Adapters["Infrastructure Adapters\n(Prisma Repositories,\nHTTP Payment Adapter, Pyroscope)"]
        Ctrl --> UC --> Domain
        UC --> Adapters
    end

    PG[("PostgreSQL 17\n(ACID + CHECK stock >= 0\n+ Idempotency Keys)")]

    UI -- "1. POST /tokens/cards\n(PAN/CVC never touch backend)" --> Gateway
    UI -- "2. /api/v1/* (HTTPS + Idempotency-Key)" --> Ctrl
    Adapters -- "3. SHA-256 signed charge\n& exponential backoff polling" --> Gateway
    Gateway -. "4. Signed webhook\n/api/v1/payments/events" .-> Ctrl
    Adapters --> PG
```

## Infrastructure, GitOps CI/CD & Observability Architecture

```mermaid
flowchart TD
    Dev["Developer Push / PR"] --> GH["GitHub Public Repo\ngiovannybm/raiz-viva-store"]

    subgraph Actions["GitHub Actions (CI / CD)"]
        CI["CI Workflow\nBuild + Tests (>=80%)\nHexagonal & Hygiene Checks\nTerraform Validate + Trivy"]
        CD["Deploy Workflow (ubuntu-24.04-arm)\nBuild ARM64 Images -> GHCR\nBump infra/k8s/kustomization.yaml"]
    end

    GH --> CI
    GH --> CD
    CD --> GHCR["GitHub Container Registry\n(linux/arm64)"]
    CD -- "GitOps tag commit [skip ci]" --> GH

    User["Shopper / Evaluator Browser"] --> CF["Cloudflare Edge + Zero Trust Tunnel\n(Managed via infra/terraform/)\nTLS 1.3 + DNS + 0 Open OCI Ports"]

    subgraph OCI["Oracle Cloud Compute (ARM64 — 11 GiB RAM) — k3s"]
        Tunnel["cloudflared daemon\n(outbound-only tunnel)"]
        Traefik["Traefik Ingress\n+ OWASP Security Headers Middleware"]
        Argo["Argo CD (GitOps Pull)\nargocd.giobadillo.dev (Guest Read-Only)"]

        subgraph AppNS["Namespace: raiz-viva"]
            FE["Frontend Pod\n(nginx-unprivileged ARM64)\nraizviva.giobadillo.dev"]
            BE["Backend Pod\n(NestJS + Prisma initContainer)\n/api/v1 & /api/docs"]
            DB[("PostgreSQL 17 StatefulSet\n5Gi local-path PVC")]
            Loki["Grafana Loki\n(JSON Logs)"]
            Pyro["Grafana Pyroscope\n(Wall-Time / Heap Flamegraphs)"]
            Prom["Prometheus\n(Internal scrape + alert rules)"]
            State["kube-state-metrics\n(Pod readiness and restarts)"]
            Alloy["Grafana Alloy\n(/collect Faro RUM)"]
            Grafana["Grafana 11.6\ngrafana.giobadillo.dev (Guest Viewer)"]
        end
    end

    CF --> Tunnel --> Traefik
    Traefik --> FE
    Traefik --> BE
    Traefik --> Argo
    Traefik --> Grafana
    Traefik -- "/collect" --> Alloy
    Argo -- "Watches infra/k8s/" --> GH
    Argo -- "Pulls images" --> GHCR
    BE --> DB
    BE -- "LOKI_PUSH_URL" --> Loki
    BE -- "PYROSCOPE_SERVER_ADDRESS" --> Pyro
    Alloy --> Loki
    Grafana --> Loki
    Grafana --> Pyro
    Grafana --> Prom
    Prom -- "internal :9464/metrics" --> BE
    Prom -- "TLS and nodes/metrics RBAC" --> Kubelet["k3s kubelet\n(Node, pod and PVC metrics)"]
    Prom --> State
```

## Live Deployment & Cloud Infrastructure (IaC)

Deployed on **Oracle Cloud Infrastructure (OCI ARM64)** running **k3s + Traefik + Argo CD (GitOps)** behind **Cloudflare Zero Trust Tunnel** (zero public ports exposed, TLS 1.3 + OWASP security headers):

- **Storefront (Frontend SPA):** [https://raizviva.giobadillo.dev](https://raizviva.giobadillo.dev)
- **Public Swagger / OpenAPI Docs:** [https://raizviva.giobadillo.dev/api/docs/](https://raizviva.giobadillo.dev/api/docs/) (OpenAPI JSON for Postman: [https://raizviva.giobadillo.dev/api/docs-json](https://raizviva.giobadillo.dev/api/docs-json))
- **API Health Check:** [https://raizviva.giobadillo.dev/api/v1/health](https://raizviva.giobadillo.dev/api/v1/health)
- **Grafana Observability (Guest Read-Only, no login required):** [https://grafana.giobadillo.dev/d/raiz-viva-overview](https://grafana.giobadillo.dev/d/raiz-viva-overview)
- **Argo CD GitOps UI (Guest Read-Only, no login required):** [https://argocd.giobadillo.dev](https://argocd.giobadillo.dev)
- **UI/UX Design System & Screens (Google Stitch — Public Read-Only):** [https://stitch.google.com/projects/8401151321567228243](https://stitch.google.com/projects/8401151321567228243)

## Grafana Dashboards

| Dashboard | What it shows |
|---|---|
| [Backend · Logs & Errors](https://grafana.giobadillo.dev/d/raiz-viva-backend-logs) | HTTP 4xx/5xx and 409 counts, payment states recorded by the API, and summarized recent request logs. |
| [Backend · Performance](https://grafana.giobadillo.dev/d/raiz-viva-backend-performance) | Prometheus request rate, 5xx ratio, p50/p95/p99 latency, p95 by route and a latency heatmap. Pyroscope adds wall-time and retained-heap flamegraphs. |
| [Frontend · Funnel & RUM](https://grafana.giobadillo.dev/d/raiz-viva-frontend-funnel) | Distinct Faro sessions per stage, checkout outcomes, browser exceptions and p75 Web Vitals (LCP, INP, CLS). Stages are counted independently, not as ordered conversions. |
| [Infrastructure & Alerts](https://grafana.giobadillo.dev/d/raiz-viva-infrastructure) | Node and pod CPU/memory, pod readiness and restarts, PostgreSQL disk headroom, scrape health and firing alerts. |

Both k3s and `pnpm obs:up` provision the same [dashboard JSON files](./infra/k8s/grafana/dashboards). For local telemetry, start the stack and set `LOKI_PUSH_URL=http://localhost:3100/loki/api/v1/push` and `PYROSCOPE_SERVER_ADDRESS=http://localhost:4040` for the backend and `VITE_FARO_COLLECTOR_URL=/collect` for the frontend. Both the Vite dev server and the production storefront route `/collect` to Alloy on the same origin. Grafana opens at [http://localhost:3001](http://localhost:3001). Traffic and interactions are needed to populate the panels. To test HTTP metrics with Docker Desktop, also start the backend with `METRICS_PORT=9464` and `METRICS_HOST=0.0.0.0` on a trusted network; Compose Prometheus scrapes `host.docker.internal:9464`. Kubernetes-only charts remain empty in Compose. The app's public HTTP listener does not serve `/metrics`.

Prometheus evaluates [three versioned alerts](./infra/k8s/prometheus/alerts.yaml): an unreachable backend scrape for 2 minutes, more than 5% HTTP 5xx with at least 20 requests per 5-minute window, and less than 15% free space on the filesystem backing the PostgreSQL volume. CI tests firing and low-traffic behavior with `promtool`. Grafana shows rule state; delivery to email or chat is not configured.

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

**Test Suites: 23 passed, 23 total** (including five PostgreSQL E2E suites using Supertest) · **Tests: 232 passed, 232 total**

| Metric | Measured | Covered / Total |
|--------|---------:|----------------:|
| Statements | 95.06% | 1001/1053 |
| Branches | 86.11% | 589/684 |
| Functions | 92.59% | 175/189 |
| Lines | 95.96% | 927/966 |

Coverage excludes test files, generated Prisma code (`src/generated/**`), bootstrap (`src/main.ts`), NestJS module wiring (`*.module.ts`), and type-only files (`*.types.ts`).

### Frontend — Vitest 5, React Testing Library, V8

**Test Files: 12 passed (12)** · **Tests: 84 passed (84)**

| Metric | Measured | Covered / Total |
|--------|---------:|----------------:|
| Statements | 88.06% | 1107/1257 |
| Branches | 85.50% | 867/1014 |
| Functions | 86.12% | 267/310 |
| Lines | 88.35% | 1077/1219 |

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
