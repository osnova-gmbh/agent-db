---
id: B-DB-023
phase: B
stage: 2
executionPhase: B
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-001
unlocks:
  - A-DB-048
  - A-DB-049
  - A-DB-050
  - B-083
  - B-084
  - B-093
  - B-102
  - B-CMD-034
  - B-DB-018
  - D-DB-012
parent: B-084
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-023: Implement `publishers`, `agent_definitions`, and immutable `agent_versions`

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-093`](b-093-implement-signed-publication-bundle-verification-adapter.md), [`B-102`](b-102-test-publication-identity-signing-and-immutability.md), [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5, 20.1, 20.3, 21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)

## Objective

Implement only the PostgreSQL schema, constraints, ownership, grants, and direct least-privilege schema checks for governed publishers, definitions, and versions.

## Canonical semantics

- `publishers.publisher_key` is globally unique and immutable. `owner_kind` permits exactly the matching platform, organization, or tenant owner columns, and accepted signing key/version metadata belongs to this governed row.
- `agent_definitions` has immutable `publisher_id` and `stable_key`, uniqueness on `(publisher_id, stable_key)`, and no tenant-local logical-agent foreign key or authority column.
- `agent_versions` is unique on `(agent_definition_id, semantic_version)`. A published row requires all code/package/image/manifest/dependency digests, runtime/SDK compatibility, signer key/version, signature, checksum, and publication-event references.
- Published identity and committed content are update- and delete-immutable. Only the allowed lifecycle progression to deprecated or retired may change selection status without changing historical attribution.

## Owned artifacts

- `packages/db-core/migrations/phase-b/023_publication.sql`
- `core.publishers`, `core.agent_definitions`, and `core.agent_versions`
- `tests/stage2/fixtures/publication/schema.fixture.ts`
- `tests/stage2/publication.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing only the three named tables, their owner-exclusivity/foreign-key/check/unique constraints, immutable-column guards, indexes, RLS policies, ownership, and grants.
2. Make the database enforce the stable pair indirectly through global `publisher_key` uniqueness and `(publisher_id, stable_key)` uniqueness, plus `(agent_definition_id, semantic_version)` version uniqueness.
3. Use an ephemeral no-login fixture role granted only the minimum direct SQL needed on these three tables to exercise constraints; separately prove `agentdb_api` has no base-table DML, ownership, or `BYPASSRLS`.
4. Assert the physical schema contains no tenant `agents` table dependency, mutable published payload column, raw private signing credential, or provider/crypto-library type.

## Required test cases

- [ ] Through the ephemeral least-privileged schema role, insert one valid platform publisher, one definition, one draft version with complete commitments, and transition that row to the published shape.
- [ ] Direct SQL rejects duplicate `publisher_key`, duplicate `(publisher_id, stable_key)`, duplicate definition/semantic version, invalid owner-kind FK combinations, missing published commitments, and a definition linked to any tenant-local agent identity.
- [ ] Direct `UPDATE`/`DELETE` rejects changes to `publisher_key`, definition identity, semantic version, every digest, manifest, signer key/version, signature, checksum, and publication event after publication while allowing only legal deprecate/retire state changes.
- [ ] Concurrent direct inserts for the same definition/semantic version produce exactly one row; the unique constraint remains present under catalog introspection.
- [ ] `agentdb_api` cannot insert, update, or delete any owned base table, and a mutation probe that drops each unique/immutability/owner-exclusivity constraint makes the schema test fail.

## Acceptance criteria

- [ ] The migration and direct PostgreSQL fixture are independently executable without HTTP, application-command, or verifier setup.
- [ ] Catalog assertions prove every named column, FK, unique/check constraint, immutable guard, owner, grant, and index.
- [ ] The least-privilege and mutation probes fail if production base-table DML becomes reachable or any stable-identity/published-content invariant is removed.
- [ ] Cryptographic verification behavior remains outside this leaf; the schema stores only its immutable governed commitments.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/publication.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-023 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-023 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
