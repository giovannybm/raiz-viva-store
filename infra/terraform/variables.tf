variable "cloudflare_api_token" {
  description = "Cloudflare API Token with Zone:DNS:Edit, Zone:Zone Settings:Edit, and Account:Cloudflare Tunnel:Edit"
  type        = string
  sensitive   = true
}

variable "cloudflare_account_id" {
  description = "Cloudflare Account ID hosting the Zero Trust Tunnel"
  type        = string
}

variable "cloudflare_zone_id" {
  description = "Cloudflare Zone ID for the root domain"
  type        = string
}

variable "cloudflare_tunnel_id" {
  description = "Existing Cloudflare Tunnel UUID running on the Oracle Compute ARM64 instance"
  type        = string
}

variable "domain" {
  description = "Root domain managed in Cloudflare"
  type        = string
  default     = "giobadillo.dev"
}

variable "web_subdomains" {
  description = "HTTP/HTTPS subdomains routed through Cloudflare Tunnel to k3s Traefik (127.0.0.1:80)"
  type        = set(string)
  default     = ["raizviva", "api", "argocd", "grafana"]
}

variable "ssh_subdomain" {
  description = "Subdomain exposing SSH through Cloudflare Zero Trust Tunnel"
  type        = string
  default     = "ssh"
}

variable "manage_zone_tls_settings" {
  description = "When true, enforces TLS 1.2+, Always Use HTTPS, and Automatic HTTPS Rewrites at the zone level"
  type        = bool
  default     = false
}
