# Slice A role matrix

Machine-readable source: `role-matrix.json`.

Exact Stage 0 subset from `init-slice-a.md` § Normative role names and the
canonical specification §22.2. Privilege text is only what those sources state.
No GRANT statements are invented here, including for `agentdb_health`.

Forbidden planner aliases: `agentdb_deploy`, merged `agentdb_queue`.

| Name                         | Class      | Login      | Owns                                | Process                    | Stated privileges                                         |
| ---------------------------- | ---------- | ---------- | ----------------------------------- | -------------------------- | --------------------------------------------------------- |
| `agentdb_owner`              | ownership  | NOLOGIN    | `core`                              | none                       | owns `core`                                               |
| `agentdb_migrator`           | deployment | login      | —                                   | none                       | may `SET ROLE agentdb_owner`                              |
| `agentdb_extension_owner`    | ownership  | NOLOGIN    | approved extensions                 | none                       | owns approved extensions                                  |
| `agentdb_queue_owner`        | ownership  | NOLOGIN    | `pgboss`                            | none                       | owns `pgboss`                                             |
| `agentdb_queue_migrator`     | deployment | login      | —                                   | none                       | deployment-only pg-boss migrator                          |
| `agentdb_health`             | deployment | not stated | —                                   | not provisioned here       | named for probes; no grants in this contract              |
| `agentdb_api`                | runtime    | login      | —                                   | API core pool              | execute public core/module command and query functions    |
| `agentdb_queue_api`          | runtime    | login      | —                                   | API transport pool         | pg-boss fetch/touch/complete/fail                         |
| `agentdb_coordinator`        | runtime    | login      | —                                   | coordinator core pool      | execute bounded maintenance functions                     |
| `agentdb_queue_coordinator`  | runtime    | login      | —                                   | coordinator transport pool | pg-boss send/schedule/maintenance                         |
| `agentdb_migration_executor` | ownership  | NOLOGIN    | agent-applied tenant module objects | none                       | applies tenant module SQL; no privilege on `core` at rest |

Core roles cannot read or write `pgboss`. Queue roles cannot read or write
`core`. Canonical §22.2 also names later-stage service and worker roles; those
are outside the Stage 0 exact-eleven contract.

`agentdb_migration_executor` (canonical §22.2) is the one addition to the Stage 0
subset. `POST /v1/admin/tenants/{tenantId}/modules/apply` runs agent-supplied module
SQL as this role through a transaction-scoped `SECURITY DEFINER` entry point, never as
`agentdb_owner`: it receives `USAGE`/`CREATE` on that tenant schema, `USAGE` on `core`
and `EXECUTE` on `core.tenant_visible(uuid)` inside the apply transaction only, and
PostgreSQL refuses `SET ROLE`/`RESET ROLE` inside the entry point. It therefore cannot
write `core.*`, change RLS on core tables, or alter owner-owned package objects.
`agentdb_owner` is a member of it; it is a member of no role.

Optional packages retain these roles. `agentdb_owner` also owns opaque tenant
schemas and their forced-RLS tables/functions. Only the deployment-only
`agentdb_migrator` may install approved module SQL by assuming that role.
`agentdb_api` receives explicit EXECUTE on registered bounded dispatch functions;
no runtime role receives direct tenant table DML, registry/ledger writes, module
installation or PUBLIC-derived privileges. The installer verifies actual ACLs,
ownership, foreign keys, tenant keys and RLS before activation.
