# PostgreSQL runs in its own Container App with persistent storage and internal TCP ingress.
# The migrator, API and coordinator run in a second app and reach it by hostname. The migrator
# init container waits for the database to accept connections before it migrates.
# Every credential is generated here and handed to the app as an Azure Container Apps secret;
# nothing sensitive is written in this repository.

locals {
  # Internal TCP endpoint of the database app; resolves by app name inside the environment.
  db_host = "${var.name}-db"
  secret_names = [
    "postgres-password",
    "password-agentdb-migrator",
    "password-agentdb-queue-migrator",
    "password-agentdb-api",
    "password-agentdb-queue-api",
    "password-agentdb-coordinator",
    "password-agentdb-queue-coordinator",
    "worker-credential",
    "provider-callback-secret",
    "role-canary",
  ]
  service_image  = "${var.registry}/agentdb-service:${var.image_tag}"
  postgres_image = "${var.registry}/agentdb-postgres:${var.image_tag}"
  storage_name   = lower(replace("${var.name}st${random_string.suffix.result}", "-", ""))

  common_env = {
    AGENTDB_DEPLOYMENT_MODE          = "production"
    AGENTDB_PG_HOST                  = local.db_host
    POSTGRES_HOST_PORT               = "5432"
    POSTGRES_DB                      = "agentdb"
    AGENTDB_OIDC_ISSUER              = var.oidc_issuer
    AGENTDB_OIDC_AUDIENCE            = var.oidc_audience
    AGENTDB_OIDC_ALGORITHMS          = "ML-DSA-65"
    AGENTDB_OIDC_JWKS_URI            = var.oidc_jwks_uri
    AGENTDB_API_PRODUCT_PORT         = "8080"
    AGENTDB_API_PROBE_PORT           = "8081"
    AGENTDB_COORDINATOR_PRODUCT_PORT = "8082"
    AGENTDB_COORDINATOR_PROBE_PORT   = "8083"
    AGENTDB_ARTIFACT_STORE           = "filesystem"
    AGENTDB_ARTIFACT_ROOT            = "/var/lib/agentdb/artifacts"
    AGENTDB_STORAGE_ENCRYPTION_MODE  = "managed-cloud-cmk"
    AGENTDB_STORAGE_CMK_KEY_REF      = var.cmk_key_ref
  }
  common_secret_env = {
    AGENTDB_ROLE_CANARY                        = "role-canary"
    AGENTDB_PASSWORD_agentdb_api               = "password-agentdb-api"
    AGENTDB_PASSWORD_agentdb_queue_api         = "password-agentdb-queue-api"
    AGENTDB_PASSWORD_agentdb_coordinator       = "password-agentdb-coordinator"
    AGENTDB_PASSWORD_agentdb_queue_coordinator = "password-agentdb-queue-coordinator"
  }
}

resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "random_password" "secret" {
  for_each = toset(local.secret_names)
  length   = 40
  special  = false
}

resource "azurerm_resource_group" "this" {
  name     = "${var.name}-rg"
  location = var.location
  tags     = var.tags
}

resource "azurerm_log_analytics_workspace" "this" {
  name                = "${var.name}-logs"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = var.tags
}

resource "azurerm_storage_account" "this" {
  name                            = local.storage_name
  location                        = azurerm_resource_group.this.location
  resource_group_name             = azurerm_resource_group.this.name
  account_tier                    = "Premium"
  account_kind                    = "FileStorage"
  account_replication_type        = "ZRS"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  allow_nested_items_to_be_public = false
  # Container Apps mounts Azure Files with the account key, so shared keys stay enabled.
  shared_access_key_enabled = true
  tags                      = var.tags

  # The AgentDB startup gate runs in managed-cloud-cmk mode: encrypt the shares with the
  # customer-managed key it names, through an identity that can use that key.
  identity {
    type         = "UserAssigned"
    identity_ids = [var.cmk_identity_id]
  }
  customer_managed_key {
    key_vault_key_id          = var.cmk_key_ref
    user_assigned_identity_id = var.cmk_identity_id
  }
}

resource "azurerm_storage_share" "pgdata" {
  name               = "pgdata"
  storage_account_id = azurerm_storage_account.this.id
  quota              = 100
}

resource "azurerm_storage_share" "artifacts" {
  name               = "artifacts"
  storage_account_id = azurerm_storage_account.this.id
  quota              = 100
}

resource "azurerm_container_app_environment" "this" {
  name                       = "${var.name}-env"
  location                   = azurerm_resource_group.this.location
  resource_group_name        = azurerm_resource_group.this.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.this.id
  tags                       = var.tags
}

resource "azurerm_container_app_environment_storage" "pgdata" {
  name                         = "pgdata"
  container_app_environment_id = azurerm_container_app_environment.this.id
  account_name                 = azurerm_storage_account.this.name
  share_name                   = azurerm_storage_share.pgdata.name
  access_key                   = azurerm_storage_account.this.primary_access_key
  access_mode                  = "ReadWrite"
}

resource "azurerm_container_app_environment_storage" "artifacts" {
  name                         = "artifacts"
  container_app_environment_id = azurerm_container_app_environment.this.id
  account_name                 = azurerm_storage_account.this.name
  share_name                   = azurerm_storage_share.artifacts.name
  access_key                   = azurerm_storage_account.this.primary_access_key
  access_mode                  = "ReadWrite"
}

resource "azurerm_container_app" "db" {
  name                         = local.db_host
  container_app_environment_id = azurerm_container_app_environment.this.id
  resource_group_name          = azurerm_resource_group.this.name
  revision_mode                = "Single"
  tags                         = var.tags

  secret {
    name  = "postgres-password"
    value = random_password.secret["postgres-password"].result
  }

  ingress {
    external_enabled = false
    target_port      = 5432
    exposed_port     = 5432
    transport        = "tcp"
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = 1
    max_replicas = 1

    volume {
      name          = "pgdata"
      storage_name  = azurerm_container_app_environment_storage.pgdata.name
      storage_type  = "AzureFile"
      mount_options = "uid=999,gid=999,dir_mode=0700,file_mode=0600,nobrl"
    }

    container {
      name   = "db"
      image  = local.postgres_image
      cpu    = 1
      memory = "2Gi"
      env {
        name  = "POSTGRES_USER"
        value = "postgres"
      }
      env {
        name  = "POSTGRES_DB"
        value = "postgres"
      }
      env {
        name  = "PGDATA"
        value = "/var/lib/postgresql/data/pgdata"
      }
      env {
        name        = "POSTGRES_PASSWORD"
        secret_name = "postgres-password"
      }
      volume_mounts {
        name = "pgdata"
        path = "/var/lib/postgresql/data"
      }
    }
  }
}

resource "azurerm_container_app" "agentdb" {
  name                         = var.name
  container_app_environment_id = azurerm_container_app_environment.this.id
  resource_group_name          = azurerm_resource_group.this.name
  revision_mode                = "Single"
  tags                         = var.tags
  depends_on                   = [azurerm_container_app.db]

  dynamic "secret" {
    for_each = random_password.secret
    content {
      name  = secret.key
      value = secret.value.result
    }
  }

  ingress {
    external_enabled = var.external_ingress
    target_port      = 8080
    transport        = "http"
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = 1
    max_replicas = 1

    volume {
      name         = "artifacts"
      storage_name = azurerm_container_app_environment_storage.artifacts.name
      storage_type = "AzureFile"
      # The service image runs as agentdb (uid 10001, group node 1000); keep artifacts private to it.
      mount_options = "uid=10001,gid=1000,dir_mode=0700,file_mode=0600,nobrl"
    }

    init_container {
      name    = "wait-for-db"
      image   = local.postgres_image
      command = ["sh", "-c", "until pg_isready -h ${local.db_host} -p 5432 -U postgres; do sleep 2; done"]
      cpu     = 0.25
      memory  = "0.5Gi"
    }

    init_container {
      name   = "migrator"
      image  = local.service_image
      args   = ["migrate"]
      cpu    = 0.5
      memory = "1Gi"

      dynamic "env" {
        for_each = merge(local.common_env, { AGENTDB_DATABASE_SETUP = "manage", POSTGRES_USER = "postgres" })
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = merge(local.common_secret_env, {
          POSTGRES_PASSWORD                       = "postgres-password"
          AGENTDB_PASSWORD_agentdb_migrator       = "password-agentdb-migrator"
          AGENTDB_PASSWORD_agentdb_queue_migrator = "password-agentdb-queue-migrator"
        })
        content {
          name        = env.key
          secret_name = env.value
        }
      }
      volume_mounts {
        name = "artifacts"
        path = "/var/lib/agentdb/artifacts"
      }
    }

    container {
      name   = "api"
      image  = local.service_image
      args   = ["api"]
      cpu    = 0.5
      memory = "1Gi"

      dynamic "env" {
        for_each = local.common_env
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = merge(local.common_secret_env, {
          AGENTDB_WORKER_CREDENTIAL        = "worker-credential"
          AGENTDB_PROVIDER_CALLBACK_SECRET = "provider-callback-secret"
        })
        content {
          name        = env.key
          secret_name = env.value
        }
      }
      volume_mounts {
        name = "artifacts"
        path = "/var/lib/agentdb/artifacts"
      }
      readiness_probe {
        transport = "HTTP"
        port      = 8081
        path      = "/ready"
      }
    }

    container {
      name   = "coordinator"
      image  = local.service_image
      args   = ["coordinator"]
      cpu    = 0.5
      memory = "1Gi"

      dynamic "env" {
        for_each = local.common_env
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = local.common_secret_env
        content {
          name        = env.key
          secret_name = env.value
        }
      }
      volume_mounts {
        name = "artifacts"
        path = "/var/lib/agentdb/artifacts"
      }
    }
  }
}
