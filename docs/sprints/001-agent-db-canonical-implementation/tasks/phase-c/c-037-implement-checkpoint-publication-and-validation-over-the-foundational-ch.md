---
id: C-037
phase: C
stage: 3
executionPhase: C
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
  - A-027
  - B-031
  - B-081
unlocks:
  - B-111
  - C-038
  - C-039
  - C-042
  - C-047
  - C-CMD-002
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# C-037: Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`B-031`](../phase-b/b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-081`](../phase-b/b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md), [`C-039`](c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`C-CMD-002`](c-cmd-002-implement-database-command-create-checkpoint.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`D-062`](../phase-d/d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md)
**Canonical source:** `§12.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1259: ### 12.4 Checkpoints
> L1260:
> L1261: `checkpoints` contains:
> L1262:
> L1263: - tenant, execution, attempt;
> L1264: - monotonically increasing checkpoint number;
> L1265: - case/task/work/attempt identity;
> L1266: - agent, code, model, tool, policy, module, catalog, and tenant-schema
> L1267: compatibility requirements;
> L1268: - execution mode and authorizing grant;
> L1269: - deterministic resume cursor;
> L1270: - state artifact and hash;
> L1271: - completed action IDs;
> L1272: - pending action and wait IDs;
> L1273: - context manifest;
> L1274: - resume-format version;
> L1275: - timestamp.
> L1276:
> L1277: A checkpoint supports future execution. It is not a command to replay previous
> L1278: effects and does not preserve a Python stack or open database transaction.
> L1279: Resume cannot change execution mode; a mode change starts a new execution with
> L1280: a newly authorized grant.
> L1281:

## Scope

The context-manifest reference is nullable through Stage 4 because the canonical advanced-context
manifest is delivered in Phase D. A checkpoint without that link still preserves immutable source,
execution, attempt, cursor, compatibility, state-hash, and effect provenance. Completion requires
the Phase D full-resume proof in `D-062`, including both null and populated manifest cases.

### In scope

- Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version.
- The focused validation needed to prove: A checkpoint contains no Python stack, transaction, or replay command.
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

1. Read `§12.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: A checkpoint contains no Python stack, transaction, or replay command.
4. Implement only this behavior: Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] A checkpoint contains no Python stack, transaction, or replay command.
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
