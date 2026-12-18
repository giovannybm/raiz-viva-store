# Raíz Viva — Tienda Naturista (`raiz-viva-store`)

[![CI](https://github.com/giovannybm/raiz-viva-store/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/giovannybm/raiz-viva-store/actions/workflows/ci.yml)
[![Deploy](https://github.com/giovannybm/raiz-viva-store/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/giovannybm/raiz-viva-store/actions/workflows/deploy.yml)
[![Tests](https://img.shields.io/badge/tests-326%2F326%20passed-0B5D47?logo=jest&logoColor=white)](#automated-test-suite--coverage-report)
[![Backend Coverage](https://img.shields.io/badge/backend%20coverage-94.6%25-0B5D47)](#automated-test-suite--coverage-report)
[![Frontend Coverage](https://img.shields.io/badge/frontend%20coverage-95.1%25-0B5D47)](#automated-test-suite--coverage-report)
[![HTTP Observatory](https://img.shields.io/badge/HTTP%20Observatory-A%2B%20(135%2F135)-0B5D47)](https://developer.mozilla.org/en-US/observatory/analyze?host=raizviva.giobadillo.dev)

Full-stack e-commerce and shopping cart monorepo for **Raíz Viva**, a natural products store (*tienda naturista*), built with **React 19 + Vite + Redux Toolkit + shadcn/ui**, **NestJS + Prisma 7 + PostgreSQL 17**, and a **Clean / Hexagonal Architecture** with Railway Oriented Programming (`Result<T, E>`).

## Live Demo

| Service | Public link |
|---|---|
| **Storefront** | [raizviva.giobadillo.dev](https://raizviva.giobadillo.dev/) |
| **API documentation** | [Swagger UI](https://raizviva.giobadillo.dev/api/docs/) · [OpenAPI JSON / Postman import](https://raizviva.giobadillo.dev/api/docs-json) · [API health](https://raizviva.giobadillo.dev/api/v1/health) |
| **Observability** | [Grafana overview](https://grafana.giobadillo.dev/d/raiz-viva-overview) · [All four dashboards](#grafana-dashboards) |
| **GitOps** | [Argo CD](https://argocd.giobadillo.dev/) · [GitHub Actions](https://github.com/giovannybm/raiz-viva-store/actions) |
| **Design** | [Google Stitch project](https://stitch.google.com/projects/8401151321567228243) |

Grafana and Argo CD are available in **guest read-only mode**. Start with the [application architecture](#application-architecture), [deployment architecture](#infrastructure-and-gitops), or [telemetry architecture](#observability-architecture).

## Try a Sandbox Checkout

1. Open the [storefront](https://raizviva.giobadillo.dev/), note an in-stock product's available units, and add one to the cart.
2. Open checkout, enter **fictitious** contact and delivery information, and use **Tarjetas de prueba (Sandbox)** to pick an approved or declined test card. Never enter a real card or personal data.
3. Continue to the summary. Check the product subtotal, base fee, delivery fee, and final total before confirming.
4. Confirm the payment and check the result. An approved order reduces available stock; a declined order leaves it unchanged. Return to the catalog and reload to check.
5. For recovery, refresh mid-checkout. The checkout restores its draft without restoring PAN, CVC, payment tokens, or legal consent. If a transaction is already pending, the app can resume its status check; otherwise re-enter the sandbox card and confirm again when prompted.

The automated checkout tests use mocked payment responses; the above steps exercise the live sandbox.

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
│   ├── k8s/            # Kustomize: app, ingress, Grafana dashboards, Prometheus and alerts
│   ├── argocd/         # Argo CD Application & Ingress
│   ├── observability/  # Local Prometheus scrape configuration
│   └── terraform/      # Cloudflare tunnel configuration and DNS records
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
| `pnpm test:coverage` | Runs Jest against local PostgreSQL 17, then Jest with jsdom for the frontend. Both enforce at least 80% coverage for statements, branches, functions, and lines. |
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
| **Testing & Quality** | Jest 30 across both apps, Supertest (PostgreSQL 17 E2E and concurrency tests), React Testing Library, jsdom and V8 coverage (`>= 80%` enforced) |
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
    Adapters -- "5. Commit payment result and stock atomically" --> PG
```

The browser sends card numbers and CVC directly to the sandbox gateway for tokenization. NestJS receives the token, calculates the totals on the server, and uses the idempotency key to make a retried checkout safe. The [database ERD](#database-model-erd) and [payment reconciliation notes](./docs/payment-reconciliation.md) document persistence and recovery.

## AI-assisted Development

- **Planning and review:** used GSD skills through the coding CLI to break down phases, review implementations, and turn acceptance criteria into verification checks.
- **Design handoff:** used the **Google Stitch MCP** to reference the [public design project](https://stitch.google.com/projects/8401151321567228243) while implementing the storefront and checkout in React.
- **Merge workflow:** new changes go through feature branches, pull requests, and GitHub Actions. Builds, Jest coverage, security checks and deployment evidence are the validation gates; AI output is not evidence by itself.

AI tooling is not required to run the project. Internal plans, prompts, MCP credentials, and sandbox secrets are not part of the public repository.

## Infrastructure and GitOps

```mermaid
flowchart LR
    Browser["Shopper / reviewer"] --> Edge["Cloudflare HTTPS"]
    Repo["GitHub main (protected)"] --> CI["GitHub Actions CI\n(changed-component gate + Trivy)"]
    CI -->|"Only on CI success"| CD["GitHub Actions CD"]
    CD -->|"Publish ARM64 digests"| Registry["GHCR"]
    CD -->|"Open Promotion PR"| Repo

    subgraph OCI["OCI ARM64 · k3s"]
        Tunnel["cloudflared · outbound connector"]
        Ingress["Traefik (OWASP A+)"]
        Argo["Argo CD · AppProject raiz-viva\n(data · app · observability)"]
        Store["Nginx / React SPA (2/2 + PDB)"]
        API["NestJS API (2/2 + PDB)\n+ PreSync Migrate Job"]
        DB[("PostgreSQL 17 · 5Gi PVC\n+ Daily Backup CronJob")]
        Grafana["Grafana (7 Dashboards)"]
        Runtime["k3s / containerd"]
        Tunnel --> Ingress
        Ingress -->|"/"| Store
        Ingress -->|"/api"| API
        Ingress --> Grafana
        Ingress --> Argo
        API --> DB
        Argo -->|"Reconcile 3 GitOps apps"| Runtime
        Runtime --> Store
        Runtime --> API
    end

    Edge -->|"Traffic over tunnel"| Tunnel
    Argo -->|"Watch main: infra/k8s"| Repo
    Runtime -->|"Pull tagged images"| Registry
```

- **CI:** component-aware build, tests and coverage (`>=80%`), naming hygiene, hardened Trivy scan (`exit-code: 1` on fixable `CRITICAL`), Terraform validation, and Prometheus alert tests in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml).
- **CD & Promotion PRs:** [the deploy workflow](./.github/workflows/deploy.yml) runs only after `CI` succeeds on `main` (`workflow_run`), rebuilds only changed components, publishes immutable ARM64 `@sha256` digests to GHCR, and opens a GitOps promotion PR against protected `main`. Merging the PR triggers Argo CD sync and binding verification ([`scripts/verify-deployment.sh`](./scripts/verify-deployment.sh)).
- **Rollback & Recovery:** declarative GitOps revert, full cold-start bootstrap, and RPO/RTO disaster recovery procedures are documented in [`docs/runbooks/rollback.md`](./docs/runbooks/rollback.md), [`docs/runbooks/bootstrap.md`](./docs/runbooks/bootstrap.md), and [`docs/runbooks/disaster-recovery.md`](./docs/runbooks/disaster-recovery.md).
- **Edge:** [Terraform](./infra/terraform) defines Cloudflare DNS and tunnel routing for the existing OCI host. Public HTTPS goes through Cloudflare; PostgreSQL and the metrics listeners have no public ingress.

## Observability Architecture

```mermaid
flowchart LR
    Browser["React / Faro"] -->|"Same-origin /collect"| Alloy["Grafana Alloy\n(Faro + Pod Logs)"]
    Backend["NestJS (2/2)"] -->|"Sanitized JSON stdout"| Alloy
    Alloy --> Loki[("Loki · 3Gi PVC · 7d")]
    Backend -->|"Wall-time & Heap (per pod)"| Pyro[("Pyroscope · 2Gi PVC · 7d")]
    Prom["Prometheus · 3Gi PVC · 7d"] -->|"Pod SD :9464/metrics"| Backend
    Prom -->|"Scrape :9187"| PgExp["postgres-exporter"]
    Prom -->|"Scrape :12345"| Alloy
    Prom -->|"Scrape :8082"| ArgoM["Argo CD Metrics"]
    Prom -->|"Scrape over TLS"| Kubelet["kubelet: node, pods and PVC"]
    Prom -->|"Scrape pod state"| State["kube-state-metrics"]
    Prom --> Rules["8 Alert Rules (promtool tested)"]
    Grafana["Grafana · 7 Dashboards · guest viewer"] --> Loki
    Grafana --> Pyro
    Grafana --> Prom
```

Prometheus provides HTTP rates and latency distributions; Loki gives request and checkout context; Faro captures browser experience; Pyroscope shows which call stacks account for wall time and retained heap. See the [Grafana dashboards](#grafana-dashboards) to explore each signal separately.

## Grafana Dashboards

| Dashboard | What it shows |
|---|---|
| [Backend · Logs & Errors](https://grafana.giobadillo.dev/d/raiz-viva-backend-logs) | HTTP 4xx/5xx and 409 counts, payment states recorded by the API, and summarized recent request logs. |
| [Backend · Performance](https://grafana.giobadillo.dev/d/raiz-viva-backend-performance) | Prometheus request rate, 5xx ratio, p50/p95/p99 latency, p95 by route and a latency heatmap. Pyroscope adds wall-time and retained-heap flamegraphs. |
| [Frontend · Funnel & RUM](https://grafana.giobadillo.dev/d/raiz-viva-frontend-funnel) | Distinct Faro sessions per stage, checkout outcomes, browser exceptions and p75 Web Vitals (LCP, INP, CLS). Stages are counted independently, not as ordered conversions. |
| [Infrastructure & Alerts](https://grafana.giobadillo.dev/d/raiz-viva-infrastructure) | Node and pod CPU/memory, pod readiness and restarts, PostgreSQL disk headroom, scrape health and firing alerts. |

### Log privacy and HTTPS evidence

Structured backend logs keep operational fields (server-generated request ID, route template, status and latency). They omit raw transaction IDs, references, error messages, request bodies and customer details. If a checkout response includes a delivery address, stdout and Loki receive only the fixed marker `"direccion":"cll*****"`; the original address does not determine the marker. Faro keeps allowed funnel events, anonymous session IDs and numeric Web Vitals, without raw URLs or exception text. These rules apply to newly emitted telemetry.

The storefront earned [A+ in MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=raizviva.giobadillo.dev) on 2026-12-18: **135 points, 12/12 checks passed** (scan `141327902`). This is an HTTP-header assessment, not a full security audit.

### Alert rules

| Signal | When it fires |
|---|---|
| Backend scrape unreachable | Prometheus cannot reach the backend metrics endpoint for 2 minutes. |
| Elevated HTTP 5xx | More than 5% 5xx responses with at least 20 requests per 5-minute window, sustained for 5 minutes. |
| PostgreSQL disk low | Less than 15% available on the filesystem backing the PostgreSQL PVC for 10 minutes. |

[Rules](./infra/k8s/prometheus/alerts.yaml) are evaluated by Prometheus and tested in CI with `promtool`. Grafana shows their state; email and chat notifications are not configured.

### Run observability locally

1. Run `pnpm obs:up` and open [local Grafana](http://localhost:3001). Compose and k3s use the same [dashboard definitions](./infra/k8s/grafana/dashboards).
2. Set `LOKI_PUSH_URL=http://localhost:3100/loki/api/v1/push` and `PYROSCOPE_SERVER_ADDRESS=http://localhost:4040` in the backend environment. Set `VITE_FARO_COLLECTOR_URL=/collect` in the frontend environment so Vite forwards telemetry to Alloy.
3. To collect backend HTTP metrics, start the backend with `METRICS_PORT=9464` and `METRICS_HOST=0.0.0.0` on a trusted development network. Local Prometheus scrapes `host.docker.internal:9464`; the app's public HTTP listener does not serve `/metrics`.
4. Browse the catalog and add a product to the cart to generate sample data. Kubernetes-only panels are empty in Compose. Stop the stack with `pnpm obs:down`.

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

**25 suites · 239 tests passed**

| Metric | Measured |
|--------|---------:|
| Statements | 94.57% |
| Branches | 82.97% |
| Functions | 92.68% |
| Lines | 95.54% |

Coverage excludes test files, generated Prisma code (`src/generated/**`), bootstrap (`src/main.ts`), NestJS module wiring (`*.module.ts`), and type-only files (`*.types.ts`).

### Frontend — Jest 30, jsdom, React Testing Library, V8

**12 suites · 87 tests passed**

| Metric | Measured |
|--------|---------:|
| Statements | 95.05% |
| Branches | 88.09% |
| Functions | 85.93% |
| Lines | 95.05% |

Coverage excludes spec files and test helpers (`src/test/**`), bootstrap (`src/main.tsx`), Vite declarations (`src/vite-env.d.ts`), and copy-owned Radix wrappers (`src/components/ui/**`).

### Verified Operational Evidence (Live OCI ARM64 Cluster)

| Verification | Measured Result |
|---|---|
| **Automated Test Suites** | **326 / 326 passed** (25 backend suites + 12 frontend suites, all coverage metrics >82%) |
| **Frontend Bundle Optimization** | Main entry reduced from **`857.99 kB` (`265.25 kB` gzip)** to **`265.18 kB` (`79.57 kB` gzip)** (`-69%`) via lazy `CheckoutModal` + vendor chunking (0 Vite chunk warnings) |
| **Concurrent Load Test (`2/2` replicas)** | **200 / 200 HTTP 200 (`0%` errors)**, **`142.7 req/s`**, **`p50 = 41.2 ms`**, **`p95 = 297.5 ms`**, **`p99 = 505.7 ms`** (10 parallel workers) |
| **Multi-Replica Asset Consistency** | Identical `index.html` SHA-256 (`c033c0fa48cbd85d`) and `HTTP 200` on all `/assets/*` across both `frontend` pods |
| **Prometheus Pod Discovery & Alerts** | **2/2** individual `backend` pod targets `up`, plus `postgres-exporter`, `alloy`, and `argocd-metrics`; **8/8** `promtool` alert unit tests passing |
| **Grafana Dashboard Validation** | **7/7** dashboards passing automated CI checks (`scripts/validate-grafana-dashboards.mjs`, zero `A/B/C` fallbacks, informative `noValue` states) |
| **PostgreSQL Backup & Restore Drill** | Live `pg_dump` (`24.0 KB` custom compressed) restored into `raiz_viva_restore_check` with exact row parity (`10/10` products) |
| **Security Headers** | MDN HTTP Observatory **A+ (135 / 135)** on `raizviva.giobadillo.dev` |
| **Architecture Decisions & Runbooks** | [`docs/adr/README.md`](./docs/adr/README.md) · [`docs/runbooks/bootstrap.md`](./docs/runbooks/bootstrap.md) · [`docs/runbooks/rollback.md`](./docs/runbooks/rollback.md) · [`docs/runbooks/disaster-recovery.md`](./docs/runbooks/disaster-recovery.md) |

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
