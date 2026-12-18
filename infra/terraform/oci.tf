# Declarative Oracle Cloud Infrastructure (OCI) ARM64 Compute & Network topology.
# Enable with manage_oci_resources = true and adopt existing resources using
# infra/terraform/imports.tf.example (zero public inbound ports — all ingress
# and SSH traverse the outbound Cloudflare Zero Trust Tunnel).

resource "oci_core_vcn" "raiz_viva" {
  count          = var.manage_oci_resources ? 1 : 0
  compartment_id = var.oci_compartment_ocid
  cidr_blocks    = [var.oci_vcn_cidr]
  display_name   = "raiz-viva-vcn"
  dns_label      = "raizviva"
}

resource "oci_core_security_list" "tunnel_only" {
  count          = var.manage_oci_resources ? 1 : 0
  compartment_id = var.oci_compartment_ocid
  vcn_id         = oci_core_vcn.raiz_viva[0].id
  display_name   = "raiz-viva-tunnel-only-sl"

  # Outbound-only egress (required for cloudflared tunnel, GHCR pulls, and sandbox API).
  # Intentionally zero public ingress rules (no exposed port 22, 80, 443, or 6443).
  egress_security_rules {
    destination      = "0.0.0.0/0"
    destination_type = "CIDR_BLOCK"
    protocol         = "all"
    stateless        = false
    description      = "Allow outbound traffic for Cloudflare Tunnel, GHCR, and OS updates"
  }
}

resource "oci_core_subnet" "k3s_node" {
  count             = var.manage_oci_resources ? 1 : 0
  compartment_id    = var.oci_compartment_ocid
  vcn_id            = oci_core_vcn.raiz_viva[0].id
  cidr_block        = var.oci_subnet_cidr
  display_name      = "raiz-viva-k3s-subnet"
  dns_label         = "k3snode"
  security_list_ids = [oci_core_security_list.tunnel_only[0].id]
}

resource "oci_core_instance" "k3s_arm64" {
  count               = var.manage_oci_resources ? 1 : 0
  availability_domain = var.oci_availability_domain
  compartment_id      = var.oci_compartment_ocid
  display_name        = var.oci_instance_display_name
  shape               = "VM.Standard.A1.Flex"

  shape_config {
    ocpus         = var.oci_instance_ocpus
    memory_in_gbs = var.oci_instance_memory_gbs
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.k3s_node[0].id
    assign_public_ip = true
    display_name     = "raiz-viva-k3s-vnic"
  }

  source_details {
    source_type             = "image"
    source_id               = var.oci_ubuntu_arm64_image_ocid
    boot_volume_size_in_gbs = var.oci_boot_volume_gbs
  }

  metadata = {
    ssh_authorized_keys = var.oci_ssh_public_key
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [source_details[0].source_id]
  }
}
