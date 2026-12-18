#!/usr/bin/env bash
set -euo pipefail

# Binding deployment verification script for Raíz Viva.
# Supports two modes:
#   --mode cluster : Verifies Argo CD sync revision + health, running pod image digests
#                    against infra/k8s/kustomization.yaml, and binding HTTP smoke tests
#                    through local Traefik (http://127.0.0.1 with Host header).
#   --mode public  : Verifies binding HTTP smoke tests against PUBLIC_BASE_URL.

MODE="cluster"
KUSTOMIZATION_FILE="infra/k8s/kustomization.yaml"
PUBLIC_BASE_URL="${PUBLIC_BASE_URL:-https://raizviva.giobadillo.dev}"
HOST_HEADER="${HOST_HEADER:-raizviva.giobadillo.dev}"
CLUSTER_HTTP_URL="${CLUSTER_HTTP_URL:-http://127.0.0.1:80}"
EXPECTED_REVISION="${EXPECTED_REVISION:-}"
KUBECTL_BIN="${KUBECTL_BIN:-sudo k3s kubectl}"
NAMESPACE="${NAMESPACE:-raiz-viva}"
ARGOCD_NAMESPACE="${ARGOCD_NAMESPACE:-argocd}"
ARGOCD_APP="${ARGOCD_APP:-raiz-viva-app}"
WAIT_SECONDS="${WAIT_SECONDS:-120}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      MODE="$2"
      shift 2
      ;;
    --kustomization)
      KUSTOMIZATION_FILE="$2"
      shift 2
      ;;
    --expected-revision)
      EXPECTED_REVISION="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

parse_kustomize_images() {
  python3 - "$KUSTOMIZATION_FILE" <<'PY'
import sys
from pathlib import Path

lines = Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
images = {}
current = None
for line in lines:
    s = line.strip()
    if s.startswith("- name: "):
        current = s.split("- name: ", 1)[1].strip()
        images[current] = {"tag": "", "digest": ""}
    elif current and s.startswith("newTag: "):
        images[current]["tag"] = s.split("newTag: ", 1)[1].strip()
    elif current and s.startswith("digest: "):
        images[current]["digest"] = s.split("digest: ", 1)[1].strip()
    elif current and not line.startswith("    "):
        current = None

for name, meta in images.items():
    key = "BACKEND" if "backend" in name else ("FRONTEND" if "frontend" in name else "")
    if key:
        print(f"{key}_IMAGE={name}")
        print(f"{key}_TAG={meta['tag']}")
        print(f"{key}_DIGEST={meta['digest']}")
PY
}

run_http_smoke() {
  local base_url="$1"
  local host_header="$2"
  local curl_extra=()
  if [[ -n "$host_header" ]]; then
    curl_extra=(-H "Host: ${host_header}")
  fi

  echo "==> Smoke test 1/4: GET /api/v1/health (waiting up to ${WAIT_SECONDS}s for rollout/sync)"
  local health_out health_code health_body deadline
  deadline=$(( $(date +%s) + WAIT_SECONDS ))
  while true; do
    health_out=$(curl -sS --max-time 15 -w "\n%{http_code}" -A "RaizViva-Verify/1.0" ${curl_extra[@]+"${curl_extra[@]}"} "${base_url}/api/v1/health" || printf '\n000')
    health_code=$(echo "$health_out" | tail -n1)
    health_body=$(echo "$health_out" | sed '$d')
    if [[ "$health_code" == "200" ]]; then
      break
    fi
    if (( $(date +%s) >= deadline )); then
      echo "FAIL: /api/v1/health returned HTTP ${health_code}" >&2
      echo "$health_body" | head -c 400 >&2
      return 1
    fi
    echo "  waiting for /api/v1/health (last HTTP ${health_code})..."
    sleep 10
  done
  echo "$health_body" | python3 -c '
import json, sys
d = json.load(sys.stdin)
assert d.get("status") == "ok", f"unexpected status: {d}"
assert d.get("database") == "up", f"unexpected database: {d}"
print("PASS: /api/v1/health -> status=ok, database=up")
'

  echo "==> Smoke test 2/4: GET /api/v1/products"
  local prod_out prod_code prod_body
  prod_out=$(curl -sS --max-time 15 -w "\n%{http_code}" -A "RaizViva-Verify/1.0" ${curl_extra[@]+"${curl_extra[@]}"} "${base_url}/api/v1/products")
  prod_code=$(echo "$prod_out" | tail -n1)
  prod_body=$(echo "$prod_out" | sed '$d')
  if [[ "$prod_code" != "200" ]]; then
    echo "FAIL: /api/v1/products returned HTTP ${prod_code}" >&2
    return 1
  fi
  echo "$prod_body" | python3 -c '
import json, sys
d = json.load(sys.stdin)
items = d if isinstance(d, list) else d.get("items") or d.get("data") or []
assert len(items) > 0, "empty product catalog"
print(f"PASS: /api/v1/products -> {len(items)} products")
'

  echo "==> Smoke test 3/4: GET /api/docs-json"
  local docs_out docs_code docs_body
  docs_out=$(curl -sS --max-time 15 -w "\n%{http_code}" -A "RaizViva-Verify/1.0" ${curl_extra[@]+"${curl_extra[@]}"} "${base_url}/api/docs-json")
  docs_code=$(echo "$docs_out" | tail -n1)
  docs_body=$(echo "$docs_out" | sed '$d')
  if [[ "$docs_code" != "200" ]]; then
    echo "FAIL: /api/docs-json returned HTTP ${docs_code}" >&2
    return 1
  fi
  echo "$docs_body" | python3 -c '
import json, sys
d = json.load(sys.stdin)
assert "openapi" in d and "/api/v1/health" in d.get("paths", {}), "invalid OpenAPI document"
version = d["openapi"]
print(f"PASS: /api/docs-json -> OpenAPI {version}")
'

  echo "==> Smoke test 4/4: GET / (frontend shell + OWASP headers)"
  local hdr_file body_file front_code
  hdr_file="$(mktemp)"
  body_file="$(mktemp)"
  trap 'rm -f "$hdr_file" "$body_file"' RETURN
  front_code=$(curl -sS --max-time 15 -D "$hdr_file" -o "$body_file" -w "%{http_code}" -A "RaizViva-Verify/1.0" ${curl_extra[@]+"${curl_extra[@]}"} "${base_url}/")
  if [[ "$front_code" != "200" ]]; then
    echo "FAIL: / returned HTTP ${front_code}" >&2
    return 1
  fi
  grep -qi "<!doctype html" "$body_file" || { echo "FAIL: / did not return HTML shell" >&2; return 1; }
  grep -qi "^x-content-type-options:.*nosniff" "$hdr_file" || { echo "FAIL: missing X-Content-Type-Options: nosniff" >&2; return 1; }
  grep -qi "^content-security-policy:" "$hdr_file" || { echo "FAIL: missing Content-Security-Policy header" >&2; return 1; }
  echo "PASS: / -> HTTP 200 HTML shell + OWASP headers verified"
}

verify_cluster_sync_and_versions() {
  eval "$(parse_kustomize_images)"

  echo "==> Checking Argo CD Application ${ARGOCD_APP} sync and health"
  local deadline=$(( $(date +%s) + WAIT_SECONDS ))
  while true; do
    local sync_status health_status sync_rev
    sync_status=$($KUBECTL_BIN -n "$ARGOCD_NAMESPACE" get application "$ARGOCD_APP" -o jsonpath='{.status.sync.status}')
    health_status=$($KUBECTL_BIN -n "$ARGOCD_NAMESPACE" get application "$ARGOCD_APP" -o jsonpath='{.status.health.status}')
    sync_rev=$($KUBECTL_BIN -n "$ARGOCD_NAMESPACE" get application "$ARGOCD_APP" -o jsonpath='{.status.sync.revision}')

    local rev_ok="true"
    if [[ -n "$EXPECTED_REVISION" && "$sync_rev" != "$EXPECTED_REVISION"* ]]; then
      rev_ok="false"
    fi

    if [[ "$sync_status" == "Synced" && "$health_status" == "Healthy" && "$rev_ok" == "true" ]]; then
      echo "PASS: Argo CD ${ARGOCD_APP} is Synced & Healthy at revision ${sync_rev}"
      break
    fi

    if (( $(date +%s) >= deadline )); then
      echo "FAIL: Argo CD timeout (sync=${sync_status}, health=${health_status}, rev=${sync_rev}, expected=${EXPECTED_REVISION:-any})" >&2
      return 1
    fi
    sleep 5
  done

  echo "==> Checking rollout status and effective running image versions"
  $KUBECTL_BIN -n "$NAMESPACE" rollout status deployment/backend --timeout=90s
  $KUBECTL_BIN -n "$NAMESPACE" rollout status deployment/frontend --timeout=90s

  for comp in backend frontend; do
    local expected_tag expected_digest actual_image actual_image_id
    if [[ "$comp" == "backend" ]]; then
      expected_tag="${BACKEND_TAG:-}"
      expected_digest="${BACKEND_DIGEST:-}"
    else
      expected_tag="${FRONTEND_TAG:-}"
      expected_digest="${FRONTEND_DIGEST:-}"
    fi

    local pod_rows
    pod_rows=$($KUBECTL_BIN -n "$NAMESPACE" get pods -l "app.kubernetes.io/name=${comp}" --field-selector=status.phase=Running -o jsonpath='{range .items[*]}{.metadata.name}{"|"}{.spec.containers[0].image}{"|"}{.status.containerStatuses[0].imageID}{"\n"}{end}')
    if [[ -z "$pod_rows" ]]; then
      echo "FAIL: no Running pods found for ${comp}" >&2
      return 1
    fi

    while IFS='|' read -r pod_name actual_image actual_image_id; do
      [[ -z "$pod_name" ]] && continue
      echo "  ${comp}/${pod_name}: spec.image=${actual_image} | imageID=${actual_image_id}"

      if [[ -n "$expected_digest" ]]; then
        if [[ "$actual_image_id" != *"$expected_digest"* && "$actual_image" != *"$expected_digest"* ]]; then
          echo "FAIL: ${comp}/${pod_name} effective digest mismatch (expected ${expected_digest})" >&2
          return 1
        fi
      elif [[ -n "$expected_tag" ]]; then
        if [[ "$actual_image" != *":${expected_tag}" ]]; then
          echo "FAIL: ${comp}/${pod_name} effective tag mismatch (expected :${expected_tag}, got ${actual_image})" >&2
          return 1
        fi
      fi
    done <<< "$pod_rows"
  done

  echo "PASS: Running backend and frontend pods match expected kustomization versions"
}

if [[ "$MODE" == "cluster" ]]; then
  verify_cluster_sync_and_versions
  run_http_smoke "$CLUSTER_HTTP_URL" "$HOST_HEADER"
elif [[ "$MODE" == "public" ]]; then
  run_http_smoke "$PUBLIC_BASE_URL" ""
else
  echo "Invalid --mode: ${MODE} (expected 'cluster' or 'public')" >&2
  exit 2
fi

echo "ALL DEPLOYMENT VERIFICATION CHECKS PASSED"
