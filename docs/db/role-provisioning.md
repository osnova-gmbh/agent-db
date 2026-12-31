# Exact eleven-role provisioning and verification

Optional database packages reuse `agentdb_migrator` and `agentdb_owner`; no module
login or tenant reader role is introduced. Approved deployment alone installs
module DDL. Runtime roles receive explicit dispatcher/export EXECUTE grants and
cannot mutate module tables or registry/ledger rows. See
[optional-database-modules.md](optional-database-modules.md) for approval,
credential, catalog and protected context requirements.

## Problem

Slice A requires exactly eleven database roles with precise, non-conflated
authorities: ownership, deployment, health, and runtime. A database security
owner needs idempotent provisioning so that running the bootstrap twice
produces the same catalog, and needs machine-checkable proof that runtime
roles cannot assume owner or migrator authority. Prior factory plans invented
forbidden aliases (`agentdb_deploy`, a merged `agentdb_queue`) that must never
appear in the product tree.

## Solution

Added a typed, compile-time-allowlisted role plan under `@agentdb/db-core`
(`packages/db-core/src/roles/`), separate from the runtime packages. The plan
is derived from `docs/db/role-matrix.json`, `init-slice-a.md`, and canonical
specification §22.2.

- `plan.ts` — the exact eleven-role `rolePlan()` with explicit `LOGIN`/`NOLOGIN`,
  `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`,
  `NOBYPASSRLS`, `INHERIT`, and memberships. `quoteIdent` refuses any
  identifier not on the compile-time allowlist. `assertNoForbiddenAlias`
  rejects `agentdb_deploy` and `agentdb_queue`.
- `provision.ts` — idempotent `provisionRoleStatements()` (guarded
  `CREATE ROLE`, which sets `LOGIN PASSWORD` only when a login role is
  created, + `ALTER ROLE` attributes + `GRANT` memberships; no statement
  runs `ALTER ROLE ... PASSWORD`, so an existing role keeps its password),
  password resolution from `AGENTDB_PASSWORD_<ROLE>` or a shared
  `AGENTDB_ROLE_CANARY`, and `redactSecrets()` that strips the
  canary and any per-role password from output. `VERIFY_ROLE_SQL` and
  `VERIFY_MEMBERSHIP_SQL` read the real `pg_roles` / `pg_auth_members`
  catalog.
- `authenticate.ts` — `assertLoginRolesAuthenticate()` connects as each login
  role with the supplied password and fails closed, naming only roles,
  SQLSTATEs and environment variable names, when PostgreSQL refuses one at
  authentication (SQLSTATE class `28`). `agentdb migrate` runs it for the
  existing login roles before it changes anything, and for every login role
  after provisioning. A run with passwords that differ from the existing
  roles therefore stops before roles, schema or queue are touched.
- `scripts/provision-roles.mjs` — cluster-bootstrap-only `provision` /
  `verify` CLI that runs statements through the existing Compose driver and
  redacts secrets from any error output.
- `scripts/compose.mjs` — honors `AGENTDB_COMPOSE_PROJECT` and
  `AGENTDB_PG_VOLUME` overrides so the role test runs in an isolated project
  and named volume.

Membership contract: `agentdb_migrator` is a member of `agentdb_owner`;
`agentdb_queue_migrator` is a member of `agentdb_queue_owner`. Runtime roles
(`agentdb_api`, `agentdb_queue_api`, `agentdb_coordinator`,
`agentdb_queue_coordinator`, `agentdb_health`) have no memberships, so they
cannot directly or transitively assume owner/migrator authority.

## Configuration

- `AGENTDB_ROLE_CANARY` — shared canary password for all login roles (test
  only).
- `AGENTDB_PASSWORD_<ROLE>` — per-role password override; falls back to the
  canary.
- `AGENTDB_COMPOSE_PROJECT`, `AGENTDB_PG_VOLUME` — isolated Compose project /
  volume for the real PG17 test.
- `scripts/gate-manifest.json` — new `roles-pg17` gate (class `docker-pg17`)
  runs `tests/workspace/roles-provision.postgres.test.ts`.

## Limitations

- This task owns role creation only. It does not create schemas, grant
  object privileges, or install pg-boss. `agentdb_health` is named and given
  `LOGIN` for probes but receives no GRANT statements, per the Slice A
  contract.
- The migration corpus is not edited.

## Implementation

- `packages/db-core/src/roles/plan.ts`, `provision.ts`, `index.ts` — typed
  plan, SQL generation, redaction, verification queries.
- `packages/db-core/src/index.ts` — re-exports the roles surface.
- `scripts/provision-roles.mjs` — bootstrap CLI.
- `scripts/compose.mjs` — isolated project/volume overrides.
- `scripts/check-role-contract.mjs` — excludes the canonical role-contract
  files from the alias scan (they are the source of truth for the forbidden
  aliases) and keeps the exact-eleven assertion.
- `tests/workspace/roles-provision.postgres.test.ts` — real PG17 catalog test:
  provisions twice, asserts the exact eleven roles and attributes, asserts
  memberships, asserts cross-owner assumption is denied, and asserts the
  canary never appears in stdout/stderr.
- `scripts/gate-manifest.json`, `tests/workspace/verification-gates.meta.test.ts`,
  `tests/workspace/ci-suite-wiring.meta.test.ts` — registered the `roles-pg17`
  gate in the manifest and pristine chain.
