locals {
  tunnel_cname = "${var.cloudflare_tunnel_id}.cfargotunnel.com"
}

resource "cloudflare_record" "web_apps" {
  for_each = var.web_subdomains

  zone_id = var.cloudflare_zone_id
  name    = each.value
  type    = "CNAME"
  content = local.tunnel_cname
  proxied = true
  ttl     = 1
  comment = "Managed by Terraform — Raíz Viva k3s ingress via Cloudflare Tunnel"
}

resource "cloudflare_zero_trust_tunnel_cloudflared_config" "oci_k3s" {
  account_id = var.cloudflare_account_id
  tunnel_id  = var.cloudflare_tunnel_id

  config {
    ingress_rule {
      hostname = "${var.ssh_subdomain}.${var.domain}"
      service  = "ssh://localhost:22"
    }

    dynamic "ingress_rule" {
      for_each = sort(tolist(var.web_subdomains))
      content {
        hostname = "${ingress_rule.value}.${var.domain}"
        service  = "http://127.0.0.1:80"
        origin_request {
          http_host_header = "${ingress_rule.value}.${var.domain}"
        }
      }
    }

    ingress_rule {
      service = "http_status:404"
    }
  }
}

resource "cloudflare_zone_settings_override" "tls_hardening" {
  count   = var.manage_zone_tls_settings ? 1 : 0
  zone_id = var.cloudflare_zone_id

  settings {
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    min_tls_version          = "1.2"
    tls_1_3                  = "on"
    brotli                   = "on"
  }
}
