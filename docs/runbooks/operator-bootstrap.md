# Initial operator authority and registration readback

This is AgentDb code and contract behavior, not agent prompt behavior. The
database function `core.bootstrap_operator`, defined in
`migrations/core/20261222000100__capability_grant_administration.sql`, creates an
explicit initial trust binding. Ordinary API and coordinator startup never invokes
it. No credential is generated or rotated.

## Bind the first platform operator

After migrations on an untouched installation, an authorized operator supplies an
existing PostgreSQL migrator connection (role `agentdb_migrator`) through standard
`PG*` environment configuration and a local JSON file containing only `issuer` and
`subject`, then runs:

```sh
node scripts/bootstrap-operator.mjs <binding-file>
```

- The command takes exactly one argument. The file must contain exactly the two
  string keys `issuer` and `subject`; anything else is rejected.
- The issuer must be the exact lowercase HTTPS JWT issuer, without credentials,
  query or fragment, at most 512 characters. The subject must be trimmed, between 1
  and 512 characters, and must match the subject the operator's identity provider
  issues.
- On success it prints one JSON line with `principalId` and `completedAt`.
- On failure it prints a fixed message and exits non-zero. It never prints
  credentials or database error details.
- Treat an uncertain outcome as requiring a retry with the same binding file,
  never a new authority or manual journal repair.

## What the SQL function does

- It is granted only to `agentdb_migrator`; execution is revoked from `PUBLIC` and
  is not granted to the API or coordinator roles.
- It locks the receipt, tenant, principal, identity, membership and publisher
  tables, and requires that none of those hold any rows. Otherwise it fails with
  `invalid_transition` (an installation that is not untouched cannot be bootstrapped).
- On an untouched installation it creates one active `platform_admin` principal,
  binds the supplied issuer and subject to it as an identity, and records a
  singleton receipt in `core.operator_bootstrap`, all in one transaction.
- An identical retry returns the stored receipt provided the bound identity is
  still active and its principal is an active platform administrator.
  A different binding, or a revoked identity, fails with `version_conflict`. This
  command is not an authority rotation mechanism.

## Registration readback

Authenticated platform administrators can call `POST /v1/admin/registration/readback`
(operation `readRegistration`) with:

- `tenantId` and `principalId`, both UUIDs, and
- `resources`, a map of optional `publisher`, `definition`, `version`,
  `installation`, `pool`, `worker` and `deployment` UUIDs. Unknown names or
  non-UUID values are rejected. An empty map checks authority before any writes.

The operation performs no mutation and takes no idempotency key. The response
contains an `authority` object and the `resources` that were found.

Readback uses one SQL statement snapshot. It requires platform scope, an active
tenant, an active principal of kind `agent`, and a current unrevoked tenant-wide
(not workspace-scoped) membership with role `member` or `tenant_admin`.
Workspace-only or other roles are insufficient and fail with `permission_denied`.

- Installation and deployment reads are constrained to the requested tenant and
  agent principal; worker reads are constrained to that principal.
- Missing resources are omitted.
- Lifecycle states are returned as stored, including disabled or retired
  resources, so callers must reject unusable state rather than treating an HTTP 200
  as readiness.
- Global publisher, definition, version and pool reads rely on the platform scope.
- Readback is not a permanent guarantee against subsequent revocation.

## Client compatibility

The generated Python client candidate is described by
`clients/python-canonical/agentdb_client/candidate.json` and
`docs/python-client-candidate.md`, which carry the current package, API and SDK
surface versions; this page deliberately does not repeat them. Consumers must use
the coordinated dependency cohort and must not bypass enum or release
compatibility checks.

## Evidence

- `tests/workspace/registration-readback.unit.test.ts` checks the catalog entry,
  request parsing and the platform-scope gate.
- `tests/workspace/bootstrap-operator.postgres.test.ts` runs the script on a
  migrated PostgreSQL 17 database: single binding, replay, conflict and role grants.
- `tests/workspace/registration-bootstrap.smoke.mjs` verifies bootstrap and readback
  against a supplied disposable database.

These are not proof of a complete JWT/JWKS HTTP deployment, a MAGE domain database
workflow, restart persistence or transferable archive installation. Full release
acceptance remains required.
