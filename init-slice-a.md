# AgentDb Slice A: repository and executable contract

## Normative authority

Read `docs/normative/agent.db -- full spec.md`, version 1.1, and verify it with
`pnpm check:normative`.

That consolidated file is the sole semantic authority. This contract narrows
its Stage 0 bootstrap scope; it does not replace or weaken the specification.

## Locked decisions

- AgentDb is the only durable agent-platform database.
- The protected platform schema is core.
- No cogit_rt_* or permanent cogit_saas schema.
- pg-boss is transport only.
- Agents have API credentials, not PostgreSQL credentials.
- Tenant modules cannot alter core and use mod_<id>__ prefixes.
- Model queries are durable and asynchronous.

## Scope: Slice A only

Implement the canonical Stage 0 bootstrap from §34, narrowed to:

- repository layout;
- PostgreSQL 17 image/profile;
- immutable SQL migration framework and checksums;
- migration advisory lock;
- ownership/deployment/runtime database roles;
- core bootstrap tables only;
- pg-boss version/spike integration boundary;
- API and coordinator process shells;
- separate core and queue connection pools;
- health/readiness/version probes;
- release manifest;
- OpenAPI v1 skeleton;
- local Compose bundle;
- contract/security test harnesses needed by the Slice A gate.

## Explicitly out of scope

- Full identity/product schema
- Query execution
- Work items, queue dispatches, or attempts
- Long-running case implementation
- Tenant module executor
- Cogit SaaS migration
- cogit-agent-sdk or cogit-runtime modifications
- Any synchronous model query route

## Required Slice A gate

The cycle is incomplete unless all are executable and passing:

1. Fresh Compose installation migrates and becomes ready.
2. Running migrations twice is safe.
3. Tampering with an applied migration checksum fails.
4. Role/grant snapshot proves API/coordinator are not owners, superusers, or
   BYPASSRLS.
5. API and coordinator start with separate core/queue credentials.
6. Queue credentials cannot read core and core credentials cannot read pgboss.
7. public is not writable by PUBLIC.
8. Release manifest reports core/API/Postgres/pg-boss dimensions independently.

## Normative role names

Use the Stage 0 subset pinned by `docs/db/role-matrix.json`. The complete
platform role catalog is in the canonical specification §22.2.
Do not invent aliases such as `agentdb_deploy` or a single `agentdb_queue`.

Ownership and deployment:

- `agentdb_owner` (NOLOGIN, owns `core`)
- `agentdb_migrator` (deployment login; may SET ROLE agentdb_owner)
- `agentdb_extension_owner` (NOLOGIN)
- `agentdb_queue_owner` (NOLOGIN, owns `pgboss`)
- `agentdb_queue_migrator` (deployment-only pg-boss migrator)
- `agentdb_health`

Runtime (four credentials, four pools):

- `agentdb_api` — API core pool
- `agentdb_queue_api` — API transport pool
- `agentdb_coordinator` — coordinator core pool
- `agentdb_queue_coordinator` — coordinator transport pool

Core roles cannot read or write `pgboss`. Queue roles cannot read or write
`core`. Owner and migrator credentials must be absent from API and
coordinator processes.

## Execution constraints

- Use hierarchical planning.
- Cite the normative proposal section in every task.
- Keep security and migration tests blocking.
- Do not advance to Slice B.
- Do not declare completion based only on an LLM judge.
