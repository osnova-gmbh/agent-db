# G-065: Audit the 21 resolved decisions against schema, code, contracts, deployment, and tests

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-063`](g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md), [`G-064`](g-064-verify-all-12-nonfunctional-requirements-with-measured-or-tested-evidenc.md)  
**Unlocks:** [`G-067`](g-067-add-automated-architecture-tests-for-every-design-prohibition.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§35`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Audit the 21 resolved decisions against schema, code, contracts, deployment, and tests. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3725: ## 35. Resolved decisions
> L3726: 
> L3727: The following are no longer open architectural forks:
> L3728: 
> L3729: 1. PostgreSQL 17 is the canonical shared backend.
> L3730: 2. `agent_core` plus one governed domain schema per tenant is the baseline.
> L3731: 3. Tenant and organization are distinct concepts.
> L3732: 4. Agent-specific canonical schemas are prohibited.
> L3733: 5. Important entities use a selective object registry; not every row is an
> L3734:    object.
> L3735: 6. Every case is a business object.
> L3736: 7. Typed tenant tables own business state; the object registry owns identity.
> L3737: 8. Events use one immutable envelope, multi-object attribution, and explicit
> L3738:    case/execution stream positions.
> L3739: 9. Current projections are mutable; historical facts are append-only.
> L3740: 10. `pg-boss` is transport only and is exactly pinned after a protocol spike.
> L3741: 11. Work item, dispatch, attempt, execution, session, and action are separate.
> L3742: 12. Worker mutations require fencing.
> L3743: 13. External actions use intent, `unknown`, reconciliation, and compensation.
> L3744: 14. Preferences are soft context; policies/invariants are deterministic.
> L3745: 15. State machines define control envelopes, not agent cognition.
> L3746: 16. Runtime DDL is prohibited; governed agent-proposed schema evolution is
> L3747:     supported through scratch/judge/approval/executor separation.
> L3748: 17. The semantic catalog is required.
> L3749: 18. OpenTelemetry/Phoenix is not canonical truth.
> L3750: 19. Cogit SDK/OpenAPI is the public compatibility boundary.
> L3751: 20. Factory is a specialized module or API peer, not a second generic core.
> L3752: 21. Tenant isolation profiles are `shared_cluster` and
> L3753:     `dedicated_database`; both preserve the same logical tenant columns,
> L3754:     commands, events, modules, and API semantics.
> L3755: 

## Scope

### In scope

- Coordinate and verify: Audit the 21 resolved decisions against schema, code, contracts, deployment, and tests.
- The focused validation needed to prove: No alternate identity, schema, queue, event, action, policy, telemetry, SDK, Factory, or isolation architecture exists.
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

1. Read `§35` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] No alternate identity, schema, queue, event, action, policy, telemetry, SDK, Factory, or isolation architecture exists.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DEC-001`](../phase-a/a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md)
- [`A-DEC-002`](../phase-a/a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md)
- [`A-DEC-003`](../phase-a/a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md)
- [`A-DEC-004`](../phase-a/a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md)
- [`A-DEC-005`](../phase-a/a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md)
- [`B-DEC-006`](../phase-b/b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md)
- [`E-DEC-007`](../phase-e/e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md)
- [`B-DEC-008`](../phase-b/b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md)
- [`A-DEC-009`](../phase-a/a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md)
- [`B-DEC-010`](../phase-b/b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md)
- [`B-DEC-011`](../phase-b/b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md)
- [`B-DEC-012`](../phase-b/b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md)
- [`D-DEC-013`](../phase-d/d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md)
- [`D-DEC-014`](../phase-d/d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md)
- [`C-DEC-015`](../phase-c/c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md)
- [`F-DEC-016`](../phase-f/f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md)
- [`E-DEC-017`](../phase-e/e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md)
- [`D-DEC-018`](../phase-d/d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md)
- [`G-DEC-019`](g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md)
- [`E-DEC-020`](../phase-e/e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md)
- [`E-DEC-021`](../phase-e/e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md)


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
