# B-003: Add protected case subtype constraints and one-transaction object/case registration

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-062`](../phase-a/a-062-add-subtype-guard-triggers-for-tenant-type-class-storage-target-and-inco.md), [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md)  
**Unlocks:** [`B-006`](b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md), [`B-068`](b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md), [`B-CMD-001`](b-cmd-001-implement-database-command-create-case.md), [`B-QA-001`](b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md), [`B-QA-002`](b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md)  
**Canonical source:** `§8.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Add protected case subtype constraints and one-transaction object/case registration. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L630: ### 8.5 Cases as business objects
> L631: 
> L632: A case is always an `objects` row with `object_class = 'business'`, plus one
> L633: `cases` row using the same UUID as its primary key. `cases` carries the matching
> L634: `object_type_id`; a composite foreign key and protected constraint trigger
> L635: require it to equal both the object row type and the `case_types.object_type_id`.
> L636: 
> L637: A case may itself be the main business object—for example, a request, claim,
> L638: review, engagement, or project. It may also coordinate work around other objects,
> L639: such as a customer, order, invoice, product, shipment, or installation. Those
> L640: links use typed foreign keys and/or `object_relationships`.
> L641: 
> L642: The case is not automatically identical to its final product. It is the durable
> L643: operational lifecycle connecting the work, evidence, decisions, and effects
> L644: that produce or change business outcomes.
> L645: 

## Scope

### In scope

- Add protected case subtype constraints and one-transaction object/case registration.
- The focused validation needed to prove: Wrong object type/class and half-created case/object states fail.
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

1. Read `§8.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Wrong object type/class and half-created case/object states fail.
4. Implement only this behavior: Add protected case subtype constraints and one-transaction object/case registration.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Wrong object type/class and half-created case/object states fail.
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
