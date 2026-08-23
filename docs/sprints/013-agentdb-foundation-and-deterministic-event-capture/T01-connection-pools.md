# T01 — Wire dual connection pools into services

**Status:** Ready
**Type:** Execution
**Effort:** M
**Repository:** `agent-db`
**Dependencies:** None

## User story

As the AgentDb API/coordinator, I want to start with two connection pools each
(one for `core` schema, one for `pgboss` schema) using my scoped runtime
credentials so the Slice A gate can prove credential separation.

## Context

- `@agentdb/platform-runtime` defines role constants but no pool factory.
- Services are non-serving process shells that start/stop without DB connections.
- AgentDb is a standalone TypeScript/Node service. Python SDK/runtime consumers
  will use its generated HTTP client; they never import this package or receive
  PostgreSQL credentials.
- The normative spec (`04-database-contracts-and-security.md` §2.3) requires:
  - API: `agentdb_api` (core) + `agentdb_queue_api` (queue)
  - Coordinator: `agentdb_coordinator` (core) + `agentdb_queue_coordinator` (queue)

## Features

- Typed pool configuration (host, port, database, credentials from env).
- Pool factory in `@agentdb/platform-runtime` that creates exactly two pools per
  service, validates role names, and refuses deployment/alias roles.
- Graceful pool shutdown on SIGTERM/SIGINT/IPC.
- No query API exposed — pools are internal plumbing for probes and gates.
- No SDK, coding-agent, hook, event-ingestion, or Slice B implementation.

## Acceptance criteria

**Usage**

- [ ] API starts with `agentdb_api` core pool and `agentdb_queue_api` queue pool.
- [ ] Coordinator starts with `agentdb_coordinator` core pool and
      `agentdb_queue_coordinator` queue pool.
- [ ] Pool configuration comes from environment variables; no hardcoded
      passwords.

**Security**

- [ ] `assertNotDeploymentRole` rejects owner/migrator credentials at startup.
- [ ] Credentials are never logged or printed.
- [ ] Pool connects only to its declared schema search_path.

**Integration**

- [ ] Services still emit lifecycle JSON events on start/stop.
- [ ] Existing non-Docker tests still pass (shell lifecycle, import-smoke).
- [ ] Docker integration test verifies both services connect and report pool
      readiness.
- [ ] No direct PostgreSQL client is added to `cogit-agent-sdk`,
      `cogit-runtime`, or any agent repository.

## Testing

- [ ] Unit test: pool factory rejects invalid roles, builds correct config.
- [ ] Docker integration test: start Compose → provision roles → start services
      → verify pools can execute `SELECT 1` on their schema → stop.
- [ ] Verify credentials are absent from stdout/stderr.

## Implementation guidance

- Add `pg` as a workspace dependency (already in pnpm-lock for test workspace).
- Create `packages/platform-runtime/src/pools.ts` with typed pool factory.
- Extend `runProcessShell` or create a `runServiceWithPools` helper.
- Use `search_path` = the target schema + `pg_catalog` per pool.
- Credential env pattern: `AGENTDB_PASSWORD_<role_name>` (already used by
  role provisioning and compose scripts).
- Record exact commands/results in `evidence/T01.md`, commit only T01-owned
  changes, request T00 reconciliation, and stop.
