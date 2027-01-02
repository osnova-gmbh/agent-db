output "server_ipv4" {
  description = "Public IPv4 address of the AgentDB server."
  value       = hcloud_server.this.ipv4_address
}
