# D-052: Test immutable event/attribution/relationship mutation denial and correction-head integrity

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-072`](../phase-a/a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md)–[`A-074`](../phase-a/a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md), [`D-050`](d-050-implement-stream-hash-anchor-verification-commands.md)  
**Unlocks:** [`D-064`](d-064-run-and-record-the-phase-d-gate.md)  
**Canonical source:** `§33.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Test immutable event/attribution/relationship mutation denial and correction-head integrity. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3497: ### 33.4 Event and trace tests
> L3498: 
> L3499: - Attempts to update/delete immutable records fail under every runtime role.
> L3500: - Attempts to mutate event attribution or relationship assertions fail.
> L3501: - Removing a correction assertion or attribution head mismatch is detected by
> L3502:   correction-event/audit-stream integrity verification.
> L3503: - Multi-object event attribution is queryable.
> L3504: - Per-case and per-execution ordering survives concurrent writers and verifies
> L3505:   against the specified canonical encoding.
> L3506: - One event cannot occupy two positions in the same stream; attribution
> L3507:   correction changes only the effective assertion view.
> L3508: - Corrections append rather than mutate.
> L3509: - Stream/hash verification detects mutation when checked against a trusted
> L3510:   external anchor.
> L3511: - Trace retrieval identifies exact agent/model/tool/policy/context/evidence
> L3512:   versions and excludes secrets.
> L3513: 

## Scope

### In scope

- Coordinate and verify: Test immutable event/attribution/relationship mutation denial and correction-head integrity.
- The focused validation needed to prove: All §33.4 mutation/correction cases pass under every runtime role.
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

1. Read `§33.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] All §33.4 mutation/correction cases pass under every runtime role.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-QA-001`](d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md)
- [`D-QA-002`](d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md)
- [`D-QA-004`](d-qa-004-verify-multi-object-event-attribution-is-queryable.md)
- [`D-QA-007`](d-qa-007-verify-corrections-append-rather-than-mutate.md)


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
