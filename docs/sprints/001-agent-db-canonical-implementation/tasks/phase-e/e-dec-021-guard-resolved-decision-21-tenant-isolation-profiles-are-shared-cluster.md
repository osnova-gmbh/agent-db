# E-DEC-021: Guard resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics

**Phase:** E — Domain platform  
**Track:** Resolved architecture decisions  
**Kind:** `architecture-verification`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-039`](e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md)  
**Unlocks:** [`G-065`](../phase-g/g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md)  
**Canonical source:** `§35 decision 21`; canonical lines 3752–3754  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-065`](../phase-g/g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md)  

## Objective

Guard resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3752: 21. Tenant isolation profiles are `shared_cluster` and
> L3753:     `dedicated_database`; both preserve the same logical tenant columns,
> L3754:     commands, events, modules, and API semantics.

## Scope

### In scope

- Guard resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics.
- The focused validation needed to prove: Schema, code, contracts, and tests conform to resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics.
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

1. Read `§35 decision 21` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Schema, code, contracts, and tests conform to resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Schema, code, contracts, and tests conform to resolved decision 21: Tenant isolation profiles are `shared_cluster` and `dedicated_database`; both preserve the same logical tenant columns, commands, events, modules, and API semantics.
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
