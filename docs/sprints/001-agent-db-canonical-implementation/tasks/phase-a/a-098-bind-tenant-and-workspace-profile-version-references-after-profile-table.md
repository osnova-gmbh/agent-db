---
id: A-098
phase: A
stage: 1
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-031
  - A-042
  - A-095
  - A-097
unlocks:
  - A-106
  - G-040
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-098: Bind tenant and workspace profile-version references after profile tables exist

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md), [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-095`](a-095-create-immutable-classification-profile-versions-with-handling-residency.md), [`A-097`](a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-106`](a-106-run-and-record-the-phase-a-gate.md), [`G-040`](../phase-g/g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md)  
**Canonical source:** `§§7.1, 7.3, 22.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Bind tenant and workspace profile-version references after profile tables exist. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L326: ### 7.1 Tenant
> L327:
> L328: A tenant is the hard isolation, ownership, encryption, retention, quota, and
> L329: administrative boundary.
> L330:
> L331: `tenants` contains:
> L332:
> L333: - `id uuid`;
> L334: - `external_ref text`;
> L335: - `slug text`;
> L336: - `display_name text`;
> L337: - `schema_name name`;
> L338: - `isolation_profile`: `shared_cluster` or `dedicated_database`;
> L339: - `default_workspace_id uuid`;
> L340: - `status`: `provisioning`, `active`, `suspended`, `deleting`, `deleted`;
> L341: - `settings jsonb`;
> L342: - `retention_profile_version_id`;
> L343: - `external_source_revision bigint`;
> L344: - `tombstoned_at`;
> L345: - audit timestamps.
> L346:
> L347: Tenant slugs are not authorization keys. Deletion creates a tombstone before
> L348: physical retention processing. Delayed lifecycle messages cannot resurrect a
> L349: newer suspension or deletion.
> L350:
> L351: `shared_cluster` uses the canonical per-tenant domain schema plus tenant columns,
> L352: forced RLS, and command authorization. `dedicated_database` deploys the same
> L353: logical contracts on an isolated database for regulatory or scale needs; it
> L354: does not change API, event, or module semantics. A tenant cannot be `active`
> L355: without one tenant-preserving default workspace.
> L356:
> L357: A tenant remains `provisioning` until its opaque schema, baseline modules,
> L358: catalog, grants, RLS/security checks, and seed checks complete idempotently.
> L359: Provisioning, suspended, deleting, and deleted tenants cannot claim or execute
> L360: agent work. Only bounded provisioning/recovery commands are allowed before
> L361: activation.
> L362:
> L363: Allowed tenant transitions are:
> L364:
> L365: - `provisioning → active | deleting`;
> L366: - `active → suspended | deleting`;
> L367: - `suspended → active | deleting`;
> L368: - `deleting → deleted`;
> L369: - `deleted → provisioning` only through `restore_tenant`.
> L370:
> L371: Every transition compare-and-sets tenant version and source revision. Restore
> L372: requires an explicitly authorized source revision greater than the tombstone,
> L373: proof that required data is still retained or has been restored, and a complete
> L374: rerun of provisioning checks. If retained data cannot be restored, a new tenant
> L375: identity is provisioned instead. No delayed or equal-revision message can restore
> L376: a suspended/deleted tenant.
> L377:
> L398: ### 7.3 Workspace
> L399:
> L400: A workspace is a collaboration, case, or domain scope inside one tenant. It may
> L401: belong to an organization and may host many cases and business objects.
> L402:
> L403: `workspaces` contains:
> L404:
> L405: - `id uuid`, registered as a first-class control object;
> L406: - `tenant_id`;
> L407: - `key`, `name`;
> L408: - `status`: `active`, `suspended`, `retired`, or `deleted`;
> L409: - exact default policy, retention-profile, and classification-profile versions;
> L410: - settings and audit timestamps.
> L411:
> L412: A tenant may use one default workspace. Workspace boundaries are enforced by
> L413: authorization and indexed keys, not by trusting a request filter.
> L414: The workspace object's `objects.organization_id` is the sole physical owning
> L415: organization value; workspace views expose it through a join.
> L416:
> L417: Workspace transitions are `active → suspended | retired`,
> L418: `suspended → active | retired`, and `retired → active | deleted`; restoration
> L419: revalidates policy and module compatibility. A tenant's default workspace must
> L420: remain active. `transition_workspace` rejects suspension, retirement, or
> L421: deletion of the default unless `replace_default_workspace` atomically installs
> L422: another active same-tenant workspace. Deletion additionally requires no live
> L423: object/case references and no legal hold.
> L424:
> L2694: ### 22.8 Data protection
> L2695:
> L2696: - Secrets are external handles.
> L2697: - Sensitive fields and artifacts carry classifications.
> L2698: - Logs and traces redact credentials, tokens, personal data, and artifact bodies.
> L2699: - Encryption in transit is required.
> L2700: - Storage encryption and envelope-key integration are deployment requirements.
> L2701: - Legal holds override retention deletion.
> L2702: - Backup access is separately authorized and audited.
> L2703: - Exports preserve classification and provenance.
> L2704:
> L2705: `classification_profiles` and immutable `classification_profile_versions`
> L2706: define sensitivity, handling, residency, purpose, export, and redaction rules.
> L2707: `retention_profiles` and immutable `retention_profile_versions` define minimum
> L2708: and maximum retention, legal-hold behavior, payload erasure, envelope retention,
> L2709: and archival. Every classification or retention reference targets an exact
> L2710: version; mutable labels are never relied upon for historical enforcement.
> L2711:

## Scope

### In scope

- Bind tenant and workspace profile-version references after profile tables exist.
- The focused validation needed to prove: Every non-null profile reference is tenant-preserving and points to an immutable exact version.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§7.1, 7.3, 22.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every non-null profile reference is tenant-preserving and points to an immutable exact version.
4. Implement only this behavior: Bind tenant and workspace profile-version references after profile tables exist.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Every non-null profile reference is tenant-preserving and points to an immutable exact version.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
