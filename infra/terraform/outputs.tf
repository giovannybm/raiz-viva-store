output "storefront_url" {
  description = "Public storefront URL"
  value       = "https://raizviva.${var.domain}"
}

output "api_url" {
  description = "Public API base URL"
  value       = "https://api.${var.domain}/api/v1"
}

output "swagger_url" {
  description = "Public Swagger / OpenAPI URL"
  value       = "https://api.${var.domain}/api/docs"
}

output "argocd_url" {
  description = "Argo CD GitOps UI URL"
  value       = "https://argocd.${var.domain}"
}

output "grafana_url" {
  description = "Grafana observability UI URL"
  value       = "https://grafana.${var.domain}"
}

output "oci_instance_id" {
  description = "Managed OCI ARM64 Compute instance OCID (null when manage_oci_resources is false)"
  value       = var.manage_oci_resources ? oci_core_instance.k3s_arm64[0].id : null
}
