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

# --- Oracle Cloud Infrastructure (OCI) ARM64 Compute & Network ---

variable "manage_oci_resources" {
  description = "When true, manages/imports the OCI VCN, tunnel-only Security List, Subnet, and ARM64 k3s Compute Instance"
  type        = bool
  default     = false
}

variable "oci_region" {
  description = "OCI region identifier (e.g. us-ashburn-1, sa-bogota-1)"
  type        = string
  default     = "us-ashburn-1"
}

variable "oci_compartment_ocid" {
  description = "OCI Compartment OCID hosting the k3s ARM64 node"
  type        = string
  default     = ""
}

variable "oci_availability_domain" {
  description = "OCI Availability Domain name for the Compute instance"
  type        = string
  default     = ""
}

variable "oci_vcn_cidr" {
  description = "CIDR block for the Raíz Viva VCN"
  type        = string
  default     = "10.0.0.0/16"
}

variable "oci_subnet_cidr" {
  description = "CIDR block for the k3s node subnet"
  type        = string
  default     = "10.0.0.0/24"
}

variable "oci_instance_display_name" {
  description = "Display name of the OCI ARM64 Compute instance"
  type        = string
  default     = "raiz-viva-k3s-arm64"
}

variable "oci_instance_ocpus" {
  description = "OCPU count for VM.Standard.A1.Flex"
  type        = number
  default     = 2
}

variable "oci_instance_memory_gbs" {
  description = "Memory in GB for VM.Standard.A1.Flex"
  type        = number
  default     = 12
}

variable "oci_boot_volume_gbs" {
  description = "Boot volume size in GB"
  type        = number
  default     = 200
}

variable "oci_ubuntu_arm64_image_ocid" {
  description = "Ubuntu ARM64 image OCID used to provision the Compute instance"
  type        = string
  default     = ""
}

variable "oci_ssh_public_key" {
  description = "SSH public key authorized on the ubuntu user (accessed via Cloudflare Tunnel)"
  type        = string
  default     = ""
}
