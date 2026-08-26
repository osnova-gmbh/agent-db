---
id: B-067
phase: B
stage: 2
executionPhase: B
kind: adapter
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-087
  - B-037
  - B-090
unlocks:
  - B-083
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-067: Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `adapter`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-087`](../phase-a/a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md), [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-DEC-006`](b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md), [`B-DEC-008`](b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md), [`B-DEC-010`](b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md), [`B-DEC-011`](b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md), [`B-DEC-012`](b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md), [`B-PRO-001`](b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md), [`B-PRO-013`](b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md), [`B-PRO-019`](b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md)  
**Canonical source:** `§5.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L263: ### 5.5 Runtime and SDK own
> L264:
> L265: The SDK is the language-facing contract. Cogit Runtime is the primary Python
> L266: worker adapter. A worker:
> L267:
> L268: - claims work through the API;
> L269: - executes the agent loop;
> L270: - renders model-specific input from an authorized context manifest;
> L271: - records the exact compiled-input artifact and hash;
> L272: - heartbeats with an attempt token;
> L273: - records execution evidence;
> L274: - settles or parks work through the API;
> L275: - keeps only private local recovery/cache/outbox state.
> L276:
> L277: The runtime-local database is never shared coordination authority when AgentDb is
> L278: configured.
> L279:

## Scope

### In scope

- Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement.
- The focused validation needed to prove: Adapter keeps only private recovery state and never treats local storage as shared authority.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A narrow adapter behind the canonical interface, using only supported provider APIs.
- A deterministic fake plus version-specific integration tests.
- Normalized errors and no provider-specific state leaking into canonical contracts.

## Implementation steps

1. Read `§5.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest provider interface needed for: Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement.
4. Use only documented public provider APIs and stable canonical identities; keep provider tables and payload shapes private.
5. Normalize retries, timeouts, duplicates, unknown outcomes, and provider errors into canonical results.
6. Implement a deterministic fake before the live integration and cover interruption/retry behavior.
7. Verify least-privilege credentials and redact payloads, tokens, and provider secrets.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Adapter keeps only private recovery state and never treats local storage as shared authority.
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
