variable "name" {
  type    = string
  default = "agentdb"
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
}

variable "admin_cidrs" {
  description = "CIDRs allowed to reach SSH and the API port."
  type        = list(string)
}

variable "registry" {
  type    = string
  default = "ghcr.io/osnova-gmbh"
}

variable "image_tag" {
  type    = string
  default = "0.2.3"
}

variable "oidc_issuer" {
  type = string
}

variable "oidc_jwks_uri" {
  type = string
}

variable "oidc_audience" {
  type    = string
  default = "agentdb-api"
}
