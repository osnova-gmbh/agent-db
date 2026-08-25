# G-064: Verify all 12 nonfunctional requirements with measured or tested evidence

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-062`](g-062-complete-an-isolated-restore-drill-against-the-canary-release.md)  
**Unlocks:** [`G-065`](g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§32`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Verify all 12 nonfunctional requirements with measured or tested evidence. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3411: ## 32. Nonfunctional requirements
> L3412: 
> L3413: - **NFR-001 Security:** least privilege, fail-closed authorization, audited
> L3414:   privilege use, secret redaction, and tenant-negative tests.
> L3415: - **NFR-002 Durability:** committed canonical state survives process, worker,
> L3416:   queue, runtime, and deployment restart.
> L3417: - **NFR-003 Integrity:** constraints, hashes, idempotency, fencing, and
> L3418:   reconciliation prevent silent contradiction.
> L3419: - **NFR-004 Availability:** no long-running case requires one long-lived process
> L3420:   or lease.
> L3421: - **NFR-005 Scalability:** indexes and bounded commands support tenant, case,
> L3422:   queue, and time access paths; large bodies are externalized.
> L3423: - **NFR-006 Reproducibility:** agent, model, tool, policy, schema, context,
> L3424:   evidence, and code versions are attributable.
> L3425: - **NFR-007 Explainability:** accepted outcomes can be traced through events,
> L3426:   evidence, decisions, and policies.
> L3427: - **NFR-008 Privacy:** purpose, classification, retention, redaction, export, and
> L3428:   deletion are explicit and testable.
> L3429: - **NFR-009 Portability:** the HTTP/SDK contract is language-neutral; PostgreSQL
> L3430:   is the canonical shared backend.
> L3431: - **NFR-010 Maintainability:** forward-only checksummed migrations and generated
> L3432:   contracts prevent schema/API drift.
> L3433: - **NFR-011 Observability:** failures, waits, stale work, ambiguity, security,
> L3434:   and migration drift are measurable.
> L3435: - **NFR-012 Recovery:** documented RPO/RTO and tested restore/reconciliation.
> L3436: 

## Scope

### In scope

- Coordinate and verify: Verify all 12 nonfunctional requirements with measured or tested evidence.
- The focused validation needed to prove: NFR-001 through NFR-012 each have a passing evidence link; assertions without evidence fail the gate.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§32` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] NFR-001 through NFR-012 each have a passing evidence link; assertions without evidence fail the gate.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-NFR-001`](g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md)
- [`G-NFR-002`](g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md)
- [`D-NFR-003`](../phase-d/d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md)
- [`C-NFR-004`](../phase-c/c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md)
- [`G-NFR-005`](g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md)
- [`D-NFR-006`](../phase-d/d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md)
- [`D-NFR-007`](../phase-d/d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md)
- [`G-NFR-008`](g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md)
- [`G-NFR-009`](g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md)
- [`A-NFR-010`](../phase-a/a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md)
- [`G-NFR-011`](g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md)
- [`G-NFR-012`](g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md)


## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
