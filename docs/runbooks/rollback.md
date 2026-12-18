# Rollback Runbook — Raíz Viva (`raiz-viva-store`)

This runbook covers declarative GitOps rollback, emergency cluster rollback, database recovery, and post-rollback verification for the OCI ARM64 `k3s` + Argo CD deployment.

---

## 1. Standard GitOps Rollback (Recommended)

Every production image promotion is committed to `infra/k8s/kustomization.yaml` via a Pull Request (`gitops/promote-<sha>`) pinning immutable image digests (`@sha256:...`). Rolling back via Git preserves the audit trail and keeps Argo CD `selfHeal: true` aligned.

1. Identify the promotion commit or PR to undo:
   ```bash
   git log --oneline -n 10 -- infra/k8s/kustomization.yaml
   ```
2. Create a rollback branch and revert the promotion commit:
   ```bash
   git checkout -b rollback/revert-<short-sha> origin/main
   git revert --no-edit <promotion-commit-sha>
   git push -u origin rollback/revert-<short-sha>
   ```
3. Open and merge the Pull Request into `main` (required CI checks pass quickly because only `infra/k8s/kustomization.yaml` changes).
4. Argo CD automatically reconciles `infra/k8s` to the previous digest(s).
5. Run the binding verification script to prove the rolled-back digest is active and healthy:
   ```bash
   ssh oci 'bash -s -- --mode cluster --kustomization /tmp/kustomization.yaml' < scripts/verify-deployment.sh
   ```

---

## 2. Emergency Immediate Rollback (While PR Is Pending)

Both `backend` and `frontend` Deployments retain **`revisionHistoryLimit: 3`** (`infra/k8s/backend.yaml`, `infra/k8s/frontend.yaml`).

> **Important:** Because Argo CD runs with `syncPolicy.automated.selfHeal: true`, an imperative `kubectl rollout undo` will be reverted by Argo CD unless automated sync is temporarily paused first.

1. Pause Argo CD auto-sync:
   ```bash
   ssh oci "sudo k3s kubectl -n argocd patch application raiz-viva --type merge -p '{\"spec\":{\"syncPolicy\":{\"automated\":null}}}'"
   ```
2. Roll back the affected Deployment (`backend` and/or `frontend`):
   ```bash
   ssh oci "sudo k3s kubectl -n raiz-viva rollout history deployment/backend"
   ssh oci "sudo k3s kubectl -n raiz-viva rollout undo deployment/backend"
   ssh oci "sudo k3s kubectl -n raiz-viva rollout status deployment/backend --timeout=90s"
   ```
3. Follow up immediately with **Section 1 (GitOps Rollback PR)** so `main` matches the cluster state, then re-enable Argo CD auto-sync:
   ```bash
   ssh oci "sudo k3s kubectl -n argocd patch application raiz-viva --type merge -p '{\"spec\":{\"syncPolicy\":{\"automated\":{\"prune\":true,\"selfHeal\":true}}}}'"
   ```

---

## 3. Database Rollback & Backup Restore

Prisma migrations follow **expand-contract** compatibility so rolling back the application container does not require destructive down-migrations.

If a data recovery is required, restore from the daily compressed dump created by `CronJob/postgres-backup` (`infra/k8s/postgres-backup.yaml`, `5Gi` PVC `postgres-backups`, 7-day retention):

1. List available dumps:
   ```bash
   ssh oci "sudo k3s kubectl -n raiz-viva exec statefulset/postgres -- sh -c 'ls -lh /backups'"
   ```
2. Scale `backend` to `0` temporarily (after pausing Argo CD auto-sync) to prevent writes during restore:
   ```bash
   ssh oci "sudo k3s kubectl -n raiz-viva scale deployment/backend --replicas=0"
   ```
3. Restore into a verification database first (`pg_restore --clean --if-exists --no-owner --no-privileges`), validate row counts, then restore into the target database and scale `backend` back to `1`.

---

## 4. Mandatory Post-Rollback Verification

No rollback (or forward release) is considered complete until all four checks pass:

1. **Argo CD:** `Application/raiz-viva` reports `Synced` and `Healthy` at the target Git revision.
2. **Effective Version:** Running `backend` and `frontend` pod `imageID` digests match `infra/k8s/kustomization.yaml`.
3. **API & Catalog Smoke Tests:** `GET /api/v1/health` (`status=ok, database=up`), `GET /api/v1/products` (non-empty), `GET /api/docs-json` (valid OpenAPI).
4. **Frontend & Security Headers:** `GET /` returns HTTP `200` HTML shell with `X-Content-Type-Options: nosniff` and `Content-Security-Policy`.
