output "api_fqdn" {
  description = "Hostname of the AgentDB API ingress."
  value       = azurerm_container_app.agentdb.ingress[0].fqdn
}

output "resource_group" {
  value = azurerm_resource_group.this.name
}
