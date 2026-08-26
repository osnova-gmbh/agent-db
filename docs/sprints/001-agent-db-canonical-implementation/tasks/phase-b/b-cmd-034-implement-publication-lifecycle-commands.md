---
id: B-CMD-034
phase: B
stage: 2
executionPhase: B
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-DB-023
unlocks:
  - A-API-006
  - B-083
  - B-084
  - B-102
  - B-API-005
parent: B-084
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-034: Implement publication lifecycle commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-102`](b-102-test-publication-identity-signing-and-immutability.md), [`B-API-005`](b-api-005-implement-publication-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5, 20.1, 20.3, 21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)

## Objective

Implement the typed publication commands and request-unit-of-work database adapter; do not own HTTP mapping or cryptographic bundle verification.

## Canonical semantics

- Own typed `register_publisher`, `transition_publisher`, `rotate_publisher_key`, `register_agent_definition`, `publish_agent_version`, `deprecate_agent_version`, and `retire_agent_version` inputs/results.
- `publish_agent_version` receives a provider-neutral verified-bundle commitment containing the exact manifest/digests/checksum/signature and signer key/version. It revalidates active publisher authority under lock but performs no network or cryptographic-provider call.
- Publisher transition to `suspended` or `revoked`, and signer-key rotation/revocation, prevents later publication. Historical published versions remain immutable and may only be deprecated or retired for future selection.
- All commands derive platform or tenant principal context through `ApiRequestUnitOfWorkPort`; a publisher label, tenant-local agent ID, or manifest claim is never accepted as authority.
- These are ordinary administrative/service-principal commands established by
  `begin_request`. They reject pool-worker authority and never accept
  claim-derived attempt context.

## Owned artifacts

- `packages/db-core/migrations/phase-b/034_publication_commands.sql`
- `packages/application/src/commands/publication.ts`
- `packages/db-core/src/api/publication-command-adapter.ts`
- `register_publisher`, `transition_publisher`, `rotate_publisher_key`, `register_agent_definition`, `publish_agent_version`, `deprecate_agent_version`, and `retire_agent_version`
- `tests/stage2/fixtures/publication/verified-command.fixture.ts`
- `tests/stage2/publication.commands.test.ts`

## Implementation requirements

1. Define versioned provider-neutral application command types and matching SQL
   signatures; bind `begin_request`, ordinary principal authorization, and
   command execution to one connection and transaction, and explicitly reject
   pool-worker authority.
2. Lock idempotency/admission identity before publisher, definition, and version parents; then validate owner authority, expected mutable version, accepted signer key/version, stable identity, and verified commitment.
3. Atomically persist the command result, immutable publication evidence/event/outbox effects, and idempotency result. Roll back all effects on any mismatch.
4. Grant only `EXECUTE` on the named functions to `agentdb_api`; never expose a generic repository, verifier credential, private key, provider SDK type, or base-table DML.

## Required test cases

- [ ] Invoke each typed command through `ApiRequestUnitOfWorkPort` with a deterministic authenticated principal and assert the SQL function receives the same trusted context and provider-neutral commitment.
- [ ] A valid pool-worker identity/attempt token is denied for every publication
      command even when it belongs to the same definition/version/pool; only
      ordinary authorized principal context from `begin_request` is accepted.
- [ ] `publish_agent_version` accepts the trusted verified-command fixture and rejects inactive/revoked publishers, stale or revoked signer key versions, mismatched `(publisher_key, stable_key)`, changed checksum/manifest commitment, and caller/manifest claims of authority.
- [ ] Publisher/key revocation races publication under the Section 21.2 lock order: either publication commits under still-current authority or revocation wins and publication leaves no version/event/outbox row.
- [ ] Two concurrent commands for one semantic version create one version; expected-version conflicts return `version_conflict`, identical idempotency replay returns the original typed result, and changed commitment returns `idempotency_conflict`.
- [ ] `transition_publisher` and `rotate_publisher_key` enforce grant/role
      authorization, expected mutable version, legal transitions, current key
      provenance, serializable transition/rotation-versus-publish races,
      identical replay, changed-commitment conflict, and immutable historical
      signer/key attribution.
- [ ] `deprecate_agent_version` and `retire_agent_version` enforce
      authorization, expected version, legal forward-only lifecycle,
      serializable concurrent transitions, identical replay, and unchanged
      checksum/signature/manifest/publication-event history.
- [ ] Mutation probes that skip signer-authority revalidation, move idempotency lookup after mutable resolution, separate request context from the transaction, or permit published-content updates make the command test fail.

## Acceptance criteria

- [ ] The command suite is independently executable with a supplied verified-bundle value and no HTTP server or production verifier.
- [ ] Application types, SQL signatures, stable results/errors, transaction scope, locks, grants, event/outbox atomicity, and idempotency are asserted directly.
- [ ] No command accepts raw bundle bytes, a provider credential/type, a tenant-local agent authority, or a free-text publisher as authorization.
- [ ] Mutation-sensitive checks fail for lost authority/revocation, lock, idempotency, unit-of-work, or atomicity enforcement.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/publication.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-034 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-034 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
