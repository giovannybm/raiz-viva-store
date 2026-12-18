# Disaster Recovery Strategy — Raíz Viva (`raiz-viva-store`)

## Recovery Objectives

| Metric | Target | Mechanism |
|---|---|---|
| **RPO** (Recovery Point Objective) | **<= 24 hours** (configurable via CronJob schedule) | Daily compressed `pg_dump --format=custom --compress=9` (`CronJob/postgres-backup` at `03:00 UTC`), 7-day local retention on `pvc/postgres-backups`, plus optional offsite HTTP PUT upload (`BACKUP_UPLOAD_URL` in `raiz-viva-backup-remote`). |
| **RTO** (Recovery Time Objective) | **~25 minutes** (full cold VM rebuild) / **< 2 minutes** (application rollback) | Declarative Terraform (`infra/terraform/`) + `k3s` + Argo CD (`infra/argocd/`) + `pg_restore`. |

---

## Failure Scenarios & Response

### 1. Single Pod Crash or Node Pressure
- **Impact:** Zero downtime.
- **Automated mitigation:** Both `backend` and `frontend` run **2 replicas** with separate `startup`/`liveness`/`readiness` probes and `PodDisruptionBudget` (`minAvailable: 1`). Kubernetes replaces the unhealthy pod automatically while the healthy replica serves 100% of traffic.

### 2. Bad Application Release
- **Impact:** Contained by `RollingUpdate` (`maxUnavailable: 0`) and binding post-deploy checks.
- **Mitigation:** Follow [`docs/runbooks/rollback.md`](./rollback.md) to revert the GitOps promotion PR (`git revert`) or trigger an immediate `kubectl rollout undo` (`revisionHistoryLimit: 3`).

### 3. Accidental Git Deletion of Stateful Manifests
- **Impact:** Zero data loss.
- **Automated mitigation:** `Application/raiz-viva-data` sets `syncPolicy.automated.prune: false`, and `StatefulSet/postgres`, `pvc/pgdata`, `pvc/postgres-backups`, and `pvc/prometheus-data` carry `argocd.argoproj.io/sync-options: Prune=false,Delete=false`.

### 4. Total Host Loss / Disk Corruption (Full DR)
1. Provision a new OCI ARM64 VM via [`infra/terraform/`](../../infra/terraform) (`manage_oci_resources = true`).
2. Follow [`docs/runbooks/bootstrap.md`](./bootstrap.md) steps 2–5 to install `cloudflared`, `k3s`, Helm, Argo CD, runtime secrets, and the three Argo CD Applications.
3. Wait for `raiz-viva-data` (`postgres-0`) to become `Ready`, then restore the latest offsite dump:
   ```bash
   sudo k3s kubectl -n raiz-viva scale deployment/backend --replicas=0
   sudo k3s kubectl -n raiz-viva exec -i statefulset/postgres -- \
     pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges \
     < latest-raiz-viva.dump
   sudo k3s kubectl -n raiz-viva scale deployment/backend --replicas=2
   ```
4. Reconcile `raiz-viva-app` and `raiz-viva-observability` in Argo CD and run `scripts/verify-deployment.sh --mode cluster`.

---

## Periodic Restore Drill

Run at least once per release cycle (or monthly) without impacting live data:
1. Create a temporary database `raiz_viva_restore_check` inside `postgres-0`.
2. Restore the newest dump from `/backups` using `pg_restore`.
3. Compare row counts across `products`, `customers`, `transactions`, `transaction_items`, and `deliveries`.
4. Drop `raiz_viva_restore_check` after confirming parity.
