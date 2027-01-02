# One VPS running AgentDB as systemd units; Podman reads the Quadlet files directly. Credentials are generated
# here and written to a root-only env file on the server; none is stored in this repository.

locals {
  secret_names = [
    "POSTGRES_PASSWORD",
    "AGENTDB_PASSWORD_agentdb_migrator",
    "AGENTDB_PASSWORD_agentdb_queue_migrator",
    "AGENTDB_PASSWORD_agentdb_api",
    "AGENTDB_PASSWORD_agentdb_queue_api",
    "AGENTDB_PASSWORD_agentdb_coordinator",
    "AGENTDB_PASSWORD_agentdb_queue_coordinator",
    "AGENTDB_WORKER_CREDENTIAL",
    "AGENTDB_PROVIDER_CALLBACK_SECRET",
    "AGENTDB_ROLE_CANARY",
  ]

  env_file = join("\n", concat(
    [for k in local.secret_names : "${k}=${random_password.secret[k].result}"],
    [
      "AGENTDB_DEPLOYMENT_MODE=production",
      "AGENTDB_PG_HOST=agentdb-db",
      "POSTGRES_HOST_PORT=5432",
      "POSTGRES_DB=agentdb",
      "AGENTDB_OIDC_ISSUER=${var.oidc_issuer}",
      "AGENTDB_OIDC_AUDIENCE=${var.oidc_audience}",
      "AGENTDB_OIDC_ALGORITHMS=ML-DSA-65",
      "AGENTDB_OIDC_JWKS_URI=${var.oidc_jwks_uri}",
      "AGENTDB_API_PRODUCT_PORT=8080",
      "AGENTDB_API_PROBE_PORT=8081",
      "AGENTDB_COORDINATOR_PRODUCT_PORT=8082",
      "AGENTDB_COORDINATOR_PROBE_PORT=8083",
      "AGENTDB_ARTIFACT_STORE=filesystem",
      "AGENTDB_ARTIFACT_ROOT=/var/lib/agentdb/artifacts",
      # Production refuses unencrypted storage; the provider offers no customer-managed key
      # for a VPS, so the Podman volumes must live on a LUKS (dm-crypt) mount (see README).
      "AGENTDB_STORAGE_ENCRYPTION_MODE=dm-crypt",
      "",
    ],
  ))

  quadlet = {
    "agentdb.network"      = "[Network]\nNetworkName=agentdb\n"
    "agentdb-db.container" = templatefile("${path.module}/templates/db.container.tftpl", { image = "${var.registry}/agentdb-postgres:${var.image_tag}" })
    "agentdb-migrator.container" = templatefile("${path.module}/templates/service.container.tftpl", {
      image = "${var.registry}/agentdb-service:${var.image_tag}", command = "migrate", name = "migrator",
      after = "agentdb-db.service", oneshot = true, ports = []
    })
    "agentdb-api.container" = templatefile("${path.module}/templates/service.container.tftpl", {
      image = "${var.registry}/agentdb-service:${var.image_tag}", command = "api", name = "api",
      after = "agentdb-migrator.service", oneshot = false, ports = ["8080:8080"]
    })
    "agentdb-coordinator.container" = templatefile("${path.module}/templates/service.container.tftpl", {
      image = "${var.registry}/agentdb-service:${var.image_tag}", command = "coordinator", name = "coordinator",
      after = "agentdb-api.service", oneshot = false, ports = []
    })
  }

  cloud_init = templatefile("${path.module}/templates/cloud-init.yaml.tftpl", {
    prepare_b64 = base64encode(templatefile("${path.module}/templates/prepare.sh.tftpl", {
      image   = "${var.registry}/agentdb-postgres:${var.image_tag}"
      api_dns = var.api_dns
    }))
    env_b64 = base64encode(local.env_file)
    units   = { for k, v in local.quadlet : k => base64encode(v) }
  })
}

resource "random_password" "secret" {
  for_each = toset(local.secret_names)
  length   = 40
  special  = false
}

resource "hcloud_ssh_key" "this" {
  name       = "${var.name}-admin"
  public_key = var.ssh_public_key
}

resource "hcloud_firewall" "this" {
  name = "${var.name}-fw"

  rule {
    direction  = "in"
    protocol   = "tcp"
    port       = "22"
    source_ips = var.admin_cidrs
  }
  rule {
    direction  = "in"
    protocol   = "tcp"
    port       = "8080"
    source_ips = var.admin_cidrs
  }
}

resource "hcloud_server" "this" {
  name         = var.name
  server_type  = var.server_type
  image        = "ubuntu-24.04"
  location     = var.location
  ssh_keys     = [hcloud_ssh_key.this.id]
  firewall_ids = [hcloud_firewall.this.id]
  user_data    = local.cloud_init

  lifecycle {
    ignore_changes = [user_data]
  }
}
