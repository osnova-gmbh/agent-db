# D-FR-013: Trace and prove FR-013: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought

**Phase:** D — Safe effects, context, and evidence  
**Track:** Functional requirements: Events, traces, and evidence  
**Kind:** `requirement-verification`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-037`](../phase-b/b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`D-043`](d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md)  
**Unlocks:** [`G-063`](../phase-g/g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md)  
**Canonical source:** `§31 FR-013`; canonical lines 3350–3351  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-063`](../phase-g/g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md)  

## Objective

Trace and prove FR-013: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3350: - **FR-013:** Preserve immutable model/tool/action/context evidence without
> L3351:   storing hidden chain-of-thought.

## Scope

### In scope

- Trace and prove FR-013: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought.
- The focused validation needed to prove: FR-013 has direct implementation, automated test, and evidence links proving: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.


## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A traceable evidence record linking implementation, automated tests, and command output.
- A clear pass/fail result with unresolved gaps blocking completion.
- No implementation change unless a discovered gap is moved to a separate implementation ticket.

## Implementation steps

1. Read `§31 FR-013` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: FR-013 has direct implementation, automated test, and evidence links proving: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] FR-013 has direct implementation, automated test, and evidence links proving: Preserve immutable model/tool/action/context evidence without storing hidden chain-of-thought.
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
