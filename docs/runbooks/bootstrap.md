# Full Bootstrap Runbook — Raíz Viva (`raiz-viva-store`)

Reproducible procedure to provision or rebuild the entire OCI ARM64 `k3s` + Cloudflare Tunnel + Argo CD GitOps + Observability stack from scratch.

---

## 1. Provision or Import Infrastructure with Terraform

1. Copy [`infra/terraform/terraform.tfvars.example`](../../infra/terraform/terraform.tfvars.example) to `infra/terraform/terraform.tfvars` (never commit secrets).
2. Configure OCI credentials (`~/.oci/config` or `OCI_*` env vars) and `TF_VAR_cloudflare_api_token`.
3. If adopting existing OCI/Cloudflare resources, follow [`infra/terraform/imports.tf.example`](../../infra/terraform/imports.tf.example).
4. Plan and apply:
   ```bash
   cd infra/terraform
   terraform init
   terraform plan
   terraform apply
   ```

---

## 2. Bootstrap Cloudflare Tunnel & `k3s` on OCI ARM64

Connect via SSH over Cloudflare Tunnel (`ssh oci`):

1. Install and register `cloudflared` as a systemd service using the tunnel token from Cloudflare Zero Trust.
2. Install **k3s** (bundled with Traefik and `local-path` StorageClass):
   ```bash
   curl -sfL https://get.k3s.io | sh -
   sudo k3s kubectl get nodes
   ```
3. Install **Helm v3**:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
   ```

---

## 3. Install Argo CD Declaratively

Use the version-controlled Helm values ([`infra/argocd/helm-values.yaml`](../../infra/argocd/helm-values.yaml)) which enforce `server.insecure: true`, `url: https://argocd.giobadillo.dev`, guest read-only RBAC scoped strictly to `AppProject/raiz-viva`, and Prometheus metrics:

```bash
helm repo add argo https://argoproj.github.io/argo-helm
helm repo update
helm upgrade --install argocd argo/argo-cd \
  --namespace argocd --create-namespace \
  --kubeconfig /etc/rancher/k3s/k3s.yaml \
  -f infra/argocd/helm-values.yaml
```

---

## 4. Create Runtime Kubernetes Secrets

Secrets are intentionally kept out of Git. Create `raiz-viva-secrets` in namespace `raiz-viva`:

```bash
sudo k3s kubectl create namespace raiz-viva --dry-run=client -o yaml | sudo k3s kubectl apply -f -

sudo k3s kubectl -n raiz-viva create secret generic raiz-viva-secrets \
  --from-literal=POSTGRES_USER=raiz_viva \
  --from-literal=POSTGRES_PASSWORD='<strong-password>' \
  --from-literal=POSTGRES_DB=raiz_viva_db \
  --from-literal=DATABASE_URL='postgresql://raiz_viva:<strong-password>@postgres:5432/raiz_viva_db?schema=public' \
  --from-literal=PAYMENT_GATEWAY_URL='https://api-sandbox.example/v1' \
  --from-literal=PAYMENT_PUBLIC_KEY='<public-key>' \
  --from-literal=PAYMENT_PRIVATE_KEY='<private-key>' \
  --from-literal=PAYMENT_INTEGRITY_SECRET='<integrity-secret>' \
  --from-literal=PAYMENT_EVENTS_SECRET='<events-secret>' \
  --dry-run=client -o yaml | sudo k3s kubectl apply -f -
```

Optional offsite backup upload secret (consumed by `CronJob/postgres-backup`):
```bash
sudo k3s kubectl -n raiz-viva create secret generic raiz-viva-backup-remote \
  --from-literal=BACKUP_UPLOAD_URL='https://objectstorage.example/preauth-prefix'
```

---

## 5. Register Argo CD `AppProject` and Independent Applications

```bash
sudo k3s kubectl apply -f infra/argocd/project.yaml
sudo k3s kubectl apply -f infra/argocd/application.yaml
```

This creates three independently reconcilable Applications under `AppProject/raiz-viva`:
1. **`raiz-viva-data`** (`infra/k8s/data`): PostgreSQL 17 StatefulSet + daily backup CronJob (`prune: false`, `Prune=false,Delete=false` on persistent volumes).
2. **`raiz-viva-app`** (`infra/k8s`): `PreSync` migration Job, 2-replica `backend`, 2-replica `frontend`, PDBs, OWASP Traefik middleware, and Ingress.
3. **`raiz-viva-observability`** (`infra/k8s/observability`): Loki, Alloy, Pyroscope, Prometheus (pod discovery + Argo CD metrics), kube-state-metrics, and Grafana.

---

## 6. Post-Bootstrap Verification

Run the binding verification script against the cluster:
```bash
ssh oci 'bash -s -- --mode cluster --kustomization /tmp/kustomization.yaml' < scripts/verify-deployment.sh
```
