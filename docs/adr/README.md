# Architecture Decision Records (ADRs) — Raíz Viva (`raiz-viva-store`)

Concise record of the key software, infrastructure, security, and observability decisions behind Raíz Viva.

---

## ADR-001: Modular Monolith with Clean / Hexagonal Architecture & ROP

- **Status:** Accepted
- **Context:** The domain combines catalog reads, guest checkout, payment gateway reconciliation, and atomic PostgreSQL inventory settlement (`CHECK (stock >= 0)`).
- **Decision:** Keep a single NestJS modular monolith structured in `domain/` (zero NestJS/Prisma imports, Railway Oriented Programming `Result<T, E>`), `application/` (use cases), and `infrastructure/` (HTTP controllers, Prisma repositories, payment gateway adapter), instead of splitting into microservices.
- **Consequences:** Preserves ACID transactional stock settlement (`SAVEPOINT` + conditional `UPDATE ... WHERE stock >= qty`) without distributed-transaction complexity, while keeping domain logic 100% unit-testable and verified in CI for hexagonal purity.

---

## ADR-002: Direct Browser Card Tokenization & Server-Side Integrity Signing

- **Status:** Accepted
- **Context:** Handling raw PAN/CVC on the backend or persisting them in browser storage/logs expands PCI-DSS scope and leaks PII.
- **Decision:** Tokenize cards directly from the browser (`CheckoutModal`) to the sandbox payment gateway, isolate PAN/CVC strictly in ephemeral React state (never Redux, `sessionStorage`, or telemetry), compute SHA-256 transaction signatures exclusively on the NestJS backend, minimize PII in `GET /api/v1/transactions/:id`, and persist checkout drafts only in `sessionStorage` with a 30-minute TTL.
- **Consequences:** Raw card data never touches NestJS, PostgreSQL, Loki, or Faro; public receipt polling exposes only masked customer/delivery summaries (`direccion: cll*****`).

---

## ADR-003: Single-Node OCI ARM64 `k3s` + Cloudflare Tunnel + 3-App Argo CD GitOps

- **Status:** Accepted
- **Context:** Need a reproducible, zero-exposed-port cloud deployment with independent lifecycle management for stateful data, stateless apps, and observability.
- **Decision:** Deploy `k3s` on OCI ARM64 behind an outbound Cloudflare Zero Trust Tunnel (`cloudflared` → Traefik), managed declaratively by Argo CD under least-privilege `AppProject/raiz-viva` split into `raiz-viva-data` (`prune: false`, `Prune=false,Delete=false` on PVCs), `raiz-viva-app` (`2/2` replicas, `PreSync` migration Job, split `startup`/`readiness`/`liveness` probes, `preStop` drain, PDBs), and `raiz-viva-observability`.
- **Consequences:** Zero public inbound ports on OCI, MDN HTTP Observatory **A+ (135/135)**, and independent reconciliation/protection of PostgreSQL volumes. Single-node limitation is mitigated by daily compressed backups (`CronJob/postgres-backup`) and documented DR/bootstrap runbooks (`docs/runbooks/`).

---

## ADR-004: CI-Gated CD (`workflow_run`), Immutable `@sha256` Digests & Promotion PRs

- **Status:** Accepted
- **Context:** Protected `main` forbids direct bot pushes, and deploying in parallel with CI risks publishing unverified builds or rebuilding untouched components.
- **Decision:** Gate `.github/workflows/deploy.yml` on successful `CI` via `workflow_run`, detect changed components in both CI and CD, harden Trivy (`exit-code: "1"` on fixable `CRITICAL`), publish immutable ARM64 `@sha256` digests to GHCR, promote via automated Pull Requests (`gitops/promote-<sha>`), and run binding post-deploy smoke tests (`scripts/verify-deployment.sh`).
- **Consequences:** Every production rollout is auditable, reproducible by cryptographic digest, and reversible via `git revert` PR.

---

## ADR-005: Consolidated Alloy/Loki/Prometheus/Pyroscope Observability (7-Day Retention)

- **Status:** Accepted
- **Context:** Direct backend-to-Loki HTTP pushes coupled business runtime to telemetry transport, ephemeral Loki/Pyroscope lost history on restarts, and static Service scraping broke metrics with 2 backend replicas.
- **Decision:** Consolidate both Faro RUM (`:12347`) and Kubernetes pod stdout/stderr logs in Grafana Alloy, persist Loki (`3Gi`) and Pyroscope (`2Gi`) with uniform **7-day (`168h`) retention**, switch Prometheus to Kubernetes pod discovery (`role: pod`), add `postgres-exporter`, business Prometheus metrics, Argo CD metrics, 8 `promtool`-tested alerts, and 7 CI-validated Grafana dashboards (`scripts/validate-grafana-dashboards.mjs`).
- **Consequences:** Full per-replica observability without duplicate logs or `A/B/C` fallback labels, while keeping Grafana anonymous access restricted to curated read-only dashboards (`GF_EXPLORE_ENABLED=false`).
