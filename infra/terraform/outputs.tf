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
