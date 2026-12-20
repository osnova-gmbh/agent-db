# Approved modules on the timestamp baseline

The reference module's legacy physical range 179–340 cannot describe the
20261218 timestamp ledger. Changing that range would also leave its references
to the removed object registry unresolved. The new approved-module path uses
manifest format 2 and module platform contract **2.0**. Contract 1.0 and every
format-1 artifact retain their original meaning; neither is accepted as 2.0.

## Required prerequisite

The release needs the restricted tenant SQL executor from AgentDB PR #428.
Before that correction, tenant apply runs as `agentdb_owner`, so artifact
approval cannot establish live catalog integrity while another SQL route can
mutate owner-owned objects. This feature branch composes #428's existing
commits, including `d5b1cd223b8065be9159176baf0c92f8c61094ee`, without changing
that PR's branch or duplicating its executor implementation. The combined
candidate is verified together. The supervisor may land #428 first and update
this branch from the resulting main, or review the composed dependency as part
of this candidate; the release must include the restricted executor.

This port adds the separate shared publication lock and rejects tenant apply
for an `approved_first_party` module key before SQL execution or authority
changes. Its regression also checks that a different tenant module key cannot
alter an owner-owned approved export through the restricted executor.

## Supported boundary

The deployment operator supplies an exact approved module key and canonical
manifest SHA-256. `planModule`, `applyModule`, and operator inspection support the new path.
Successful installs have immutable, tenant-scoped receipts backing their returned
attempt IDs, including explicit repeat attempts. The installer selects it only for
format-2 manifests declaring major 2. Runtime callers cannot publish SQL or
change the approved list. Approved SQL is reviewed first-party code, not a
third-party sandbox. The separate tenant-provisioner executor stays restricted.

The platform snapshot lists `require_module_context`, `tenant_visible`,
`tenants`, and `agent_installations`, using their actual PostgreSQL signatures
and columns. Reference requests use module-owned UUIDs and tenant-first keys;
they do not revive the removed `core.objects` registry. The exact new Template
artifact is retained as a test fixture from Template commit
`5042a6d644fd099264df4ae0c1bd1a1f3b58a70f`, canonical module commitment
`ab615a2186d1870479b538b9c462b0b80780a5fcf3d6dae999d6893f83ab53dd`.

This first 2.0 implementation supports registered command/query exports and the
reference resource facade. Policy, evidence, hook, semantic-contract, event,
settings-validator and maintenance protocols are rejected rather than ignored.
Static settings schema/default metadata is retained; mutable module settings
are not part of this initial execution ABI. Scoped capability grants are not
silently treated as unscoped authority.

Installation verifies the migration prefix, table/export catalog, retained
function bodies, cross-module interface collisions, and exact dependent export
identities. Admission and binding changes share one transaction gate; new
bindings and changed export sets cannot alter a live admitted run. Runtime
readiness and dependency responses include the exact bound export identities.
Repeated installation does not restore a revoked capability. A replacement must
drain all dependent runs; an installation being
rebound supplies exact new requirements. A replacement with another existing
installation binding is rejected, so an idle installation is not silently
moved to an unapproved version. Activation and publication locks honor the
configured deployment deadline. Failed SQL or catalog checks roll back the
artifact registry, ledger and activation pointer together.

Runtime dispatch resolves the authenticated tenant or live worker execution,
requires a declared installation/export binding and current capability, checks
all supplied immutable pins, validates bounded input/output, and records command
idempotency in the existing ledger. API roles cannot invoke approved export
functions directly with a forged context. Commands lock the activation row in
the statement that reads its version and digest. Queries retain read-only
transaction compatibility. The SQL value checker also applies a conservative
262144-byte bound to serialized objects and arrays.

## Verification

`tests/workspace/approved-module.postgres.test.ts` runs the actual migrator,
operator installer, worker HTTP route decoder and database adapters on fresh
PostgreSQL 17. Its fixture checks installation/replay, request and resolution
exports, pin/binding/capability/fence denial, two-tenant isolation, direct export
denial, numeric/value bounds, lock timeout, immutable publication, drain,
rollback and additive Day-2 evolution. It also attempts an authorized tenant
module replacement of an approved export under a different module key, and
requires the restricted executor to reject it with the function definition and
core privileges unchanged. This establishes local database behavior,
not a live model run, deployment or post-quantum transport rerun.

Run the repository gate for the exact committed candidate:

```sh
pnpm pre-pr
```

After #428 and this dependency are merged and their target-branch checks pass,
merge the Template port, then update Core #304 to the actual merged AgentDB and
Template revisions. Regenerate its release cohort/module receipt from those
sources; preserve the SDK/runtime/client wheel receipts unless their actual
producer bytes change. Run the full cohort validator and the unchanged trusted
SDK/runtime workflow on that new Core head. No compatibility or merge readiness
is inferred from the source pins alone.
