variable "name" {
  type    = string
  default = "agentdb"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,48}[a-z0-9]$", var.name))
    error_message = "name must be 2-50 lowercase letters, digits or hyphens, starting with a letter."
  }
}

variable "location" {
  description = "Provider location code for the server."
  type        = string
}

variable "server_type" {
  description = "Server type; arm64 and amd64 both work with the multi-arch images."
  type        = string
  default     = "cx32"
}

variable "ssh_public_key" {
  description = "Public SSH key (not a private key) allowed to log in as root."
  type        = string

  validation {
    condition = (
      can(regex("^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\\.com|sk-ecdsa-sha2-nistp256@openssh\\.com) [A-Za-z0-9+/]+=*( [^\\r\\n]*)?$", trimspace(var.ssh_public_key)))
      && !strcontains(var.ssh_public_key, "PRIVATE KEY")
    )
    error_message = "ssh_public_key must be one OpenSSH public key line, never a private key."
  }
}

variable "admin_cidrs" {
  description = "CIDRs allowed to reach SSH and the API port."
  type        = list(string)

  validation {
    condition     = length(var.admin_cidrs) > 0 && alltrue([for c in var.admin_cidrs : can(cidrhost(c, 0))])
    error_message = "admin_cidrs must list at least one valid CIDR."
  }
  validation {
    condition     = alltrue([for c in var.admin_cidrs : !can(cidrhost(c, 0)) || tonumber(split("/", c)[1]) > 0])
    error_message = "admin_cidrs must not open SSH and the plain-HTTP API port to the whole internet (0.0.0.0/0 or ::/0)."
  }
}

variable "registry" {
  type    = string
  default = "ghcr.io/osnova-gmbh"

  validation {
    condition     = can(regex("^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)*$", var.registry))
    error_message = "registry must be a registry host with an optional lowercase path, for example ghcr.io/example."
  }
}

variable "image_tag" {
  type    = string
  default = "0.2.3"

  validation {
    condition     = can(regex("^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$", var.image_tag))
    error_message = "image_tag must be a valid OCI tag."
  }
}

variable "oidc_issuer" {
  type = string

  validation {
    condition     = can(regex("^https://[^\\s]+$", var.oidc_issuer))
    error_message = "oidc_issuer must be an https:// URL without whitespace."
  }
}

variable "oidc_jwks_uri" {
  type = string

  validation {
    condition     = can(regex("^https://[^\\s]+$", var.oidc_jwks_uri))
    error_message = "oidc_jwks_uri must be an https:// URL without whitespace."
  }
}

variable "oidc_audience" {
  type    = string
  default = "agentdb-api"
}

variable "api_dns" {
  type        = string
  description = "Client-facing DNS name for the API certificate."
  validation {
    condition     = length(var.api_dns) <= 253 && alltrue([for label in split(".", var.api_dns) : can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", label))])
    error_message = "Use a lowercase DNS name."
  }
}
