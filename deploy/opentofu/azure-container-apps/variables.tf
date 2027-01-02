variable "name" {
  description = "Name prefix for every resource."
  type        = string
  default     = "agentdb"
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
}

variable "oidc_jwks_uri" {
  description = "JWKS URI of the OIDC issuer."
  type        = string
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
  description = "Customer-managed key reference the AgentDB storage-encryption startup gate requires."
  type        = string
}
