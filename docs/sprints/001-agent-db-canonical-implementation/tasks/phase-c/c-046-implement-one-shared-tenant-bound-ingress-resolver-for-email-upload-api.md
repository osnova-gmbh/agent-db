---
id: C-046
phase: C
stage: 4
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
  - A-057
  - A-077
  - C-015
  - C-049
  - C-050
  - C-052
unlocks:
  - C-043
  - C-048
  - C-QA-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-046: Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, and schedule sources

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-057`](../phase-a/a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md), [`A-077`](../phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md), [`C-049`](c-049-create-case-intakes-with-immutable-receipt-and-processing-identity.md), [`C-050`](c-050-create-case-resolution-candidates-with-versioned-resolution-evidence.md), [`C-052`](c-052-implement-explicit-case-intake-resolution-lifecycle.md), [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-043`](c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md), [`C-048`](c-048-run-and-record-the-phase-c-gate.md), [`C-QA-002`](c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md)  
**Canonical source:** `§10.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, schedule,
provider callback, and human UI sources. Every path flows through inbox receipt → `case_intakes` →
`case_resolution_candidates` → explicit acceptance, proposal, resolution, or quarantine. No ingress
adapter creates or mutates a case directly.

Receipt identity, intake identity, signal identity, and bulk-ingestion identity remain distinct and
retain their own idempotency/provenance commitments. An accepted resolution invokes the typed case
command; ambiguity is quarantined or creates attention and never silently creates a second case.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1003: ### 10.6 Event ingestion
> L1004:
> L1005: At-least-once submission is deduplicated by
> L1006: `(tenant_id, source_system, source_event_id)` or a scoped idempotency key.
> L1007: External clients do not receive a general ability to append arbitrary case
> L1008: facts. They invoke typed commands or `ingest_signal`; those operations validate
> L1009: authority and emit attributed events.
> L1010:
> L1011: Email, upload, API, webhook, chat, schedule, provider callback, and human UI
> L1012: entry points use the same versioned case-resolution rules and source/object
> L1013: identity map. They update one existing canonical case when they concern the same
> L1014: business lifecycle; they must not create channel-specific realities. Ambiguous
> L1015: resolution is quarantined or sent to attention rather than silently creating a
> L1016: second case.
> L1017:

## Scope

### In scope

- Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, and schedule sources.
- The focused validation needed to prove: Every ingress path uses the same idempotent source/object/case resolution; ambiguity quarantines or creates attention instead of duplicating a case.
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

1. Read `§10.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every ingress path uses the same idempotent source/object/case resolution; ambiguity quarantines or creates attention instead of duplicating a case.
4. Implement only this behavior: Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, and schedule sources.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Same-key replay and different-payload conflict.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Every ingress path follows inbox → intake → candidate → explicit disposition and uses the same
      versioned source/object/case resolution rules.
- [ ] Receipt, intake, signal, and bulk-ingestion identifiers are neither reused nor collapsed.
- [ ] Ambiguity quarantines or creates attention instead of duplicating a case.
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
