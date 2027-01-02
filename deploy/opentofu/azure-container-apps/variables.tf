variable "name" {
  description = "Name prefix for every resource."
  type        = string
  default     = "agentdb"

  # The storage account name (prefix without hyphens + "st" + 6 characters) allows 3-24
  # lowercase letters and digits; Container App names allow lowercase letters, digits and hyphens.
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,14}[a-z0-9]$", var.name))
    error_message = "name must be 2-16 lowercase letters, digits or hyphens, starting with a letter and not ending with a hyphen."
  }
}

variable "location" {
  description = "Azure region to deploy into."
  type        = string
}

variable "registry" {
  description = "Container registry path holding the AgentDB images."
  type        = string
  default     = "ghcr.io/osnova-gmbh"
}

variable "image_tag" {
  description = "Tag of the agentdb-postgres and agentdb-service images."
  type        = string
  default     = "0.2.3"
}

variable "oidc_issuer" {
  description = "OIDC issuer the API trusts."
  type        = string
  validation {
    condition     = can(regex("^https://[^\\s]+$", var.oidc_issuer))
    error_message = "oidc_issuer must be an https:// URL without whitespace."
  }
}

variable "oidc_jwks_uri" {
  description = "JWKS URI of the OIDC issuer."
  type        = string
  validation {
    condition     = can(regex("^https://[^\\s]+$", var.oidc_jwks_uri))
    error_message = "oidc_jwks_uri must be an https:// URL without whitespace."
  }
}

variable "oidc_audience" {
  type    = string
  default = "agentdb-api"
}

variable "external_ingress" {
  description = "Expose the API publicly. Leave false for an environment-internal endpoint."
  type        = bool
  default     = false
}

variable "tags" {
  type    = map(string)
  default = {}
}

variable "cmk_key_ref" {
  description = "Key Vault key ID (https://<vault>.vault.azure.net/keys/<name>[/<version>]) that encrypts the storage account; the AgentDB storage-encryption startup gate requires it."
  type        = string

  validation {
    condition     = can(regex("^https://[a-z0-9-]+\\.vault\\.azure\\.net/keys/[A-Za-z0-9-]+(/[A-Za-z0-9]+)?$", var.cmk_key_ref))
    error_message = "cmk_key_ref must be a Key Vault key ID: https://<vault>.vault.azure.net/keys/<name>[/<version>]."
  }
}

variable "cmk_identity_id" {
  description = "Resource ID of a user-assigned managed identity allowed to wrap and unwrap with cmk_key_ref (for example the Key Vault Crypto Service Encryption User role)."
  type        = string

  validation {
    condition     = can(regex("(?i)^/subscriptions/[^/]+/resourceGroups/[^/]+/providers/Microsoft\\.ManagedIdentity/userAssignedIdentities/[^/]+$", var.cmk_identity_id))
    error_message = "cmk_identity_id must be the resource ID of a user-assigned managed identity."
  }
}

variable "db_tls_identity_id" {
  description = "Identity allowed to read only pg-cert and pg-key."
  type        = string
}

variable "api_tls_identity_id" {
  description = "Identity allowed to read only pg-ca, api-cert and api-key."
  type        = string
}

variable "tls_secret_ids" {
  description = "Versioned Key Vault secret URLs for PEM material, never the PEM values."
  type = object({
    pg-cert  = string
    pg-key   = string
    pg-ca    = string
    api-cert = string
    api-key  = string
  })
  validation {
    condition     = alltrue([for id in values(var.tls_secret_ids) : can(regex("^https://[a-z0-9-]+[.]vault[.]azure[.]net/secrets/[a-zA-Z0-9-]+/[a-fA-F0-9]{32}$", id))])
    error_message = "Use versioned Key Vault secret URLs."
  }
}

variable "infrastructure_subnet_id" {
  description = "Dedicated environment subnet required for external TCP ingress."
  type        = string
  default     = null
}
