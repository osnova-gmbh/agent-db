# G-067: Add automated architecture tests for every design prohibition

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-065`](g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md)  
**Unlocks:** [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§37`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Add automated architecture tests for every design prohibition. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3774: ## 37. Design prohibitions
> L3775: 
> L3776: AgentDb must not:
> L3777: 
> L3778: - collapse a case into one execution or queue job;
> L3779: - store tenant business state only in prompts, files, or generic JSON;
> L3780: - turn every database row into an object;
> L3781: - use the object registry as EAV;
> L3782: - treat events as mutable state rows;
> L3783: - claim exactly-once external effects;
> L3784: - replay historical side effects;
> L3785: - accept arbitrary unattributed event facts;
> L3786: - trust source timestamps for stream order;
> L3787: - trust caller-supplied tenant identity;
> L3788: - grant ordinary agents direct protected-table DML or runtime DDL;
> L3789: - use prompts as security or policy enforcement;
> L3790: - let a stale worker mutate through another endpoint;
> L3791: - expose provider secrets in database strings or traces;
> L3792: - treat telemetry or vendor queue tables as canonical history;
> L3793: - dual-write canonical resources independently;
> L3794: - fabricate migration history;
> L3795: - silently apply learnings or schema changes;
> L3796: - equate a user-facing case with a permanent agent identity.
> L3797: 

## Scope

### In scope

- Coordinate and verify: Add automated architecture tests for every design prohibition.
- The focused validation needed to prove: All nineteen prohibitions in §37 have a static, migration, permission, contract, or integration guard.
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

1. Read `§37` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] All nineteen prohibitions in §37 have a static, migration, permission, contract, or integration guard.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-PRO-001`](../phase-b/b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md)
- [`A-PRO-002`](../phase-a/a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md)
- [`A-PRO-003`](../phase-a/a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md)
- [`A-PRO-004`](../phase-a/a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md)
- [`A-PRO-005`](../phase-a/a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md)
- [`A-PRO-006`](../phase-a/a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md)
- [`A-PRO-007`](../phase-a/a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md)
- [`A-PRO-008`](../phase-a/a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md)
- [`A-PRO-009`](../phase-a/a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md)
- [`A-PRO-010`](../phase-a/a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md)
- [`F-PRO-011`](../phase-f/f-pro-011-enforce-prohibition-11-agentdb-must-not-grant-ordinary-agents-direct-pro.md)
- [`C-PRO-012`](../phase-c/c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md)
- [`B-PRO-013`](../phase-b/b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md)
- [`D-PRO-014`](../phase-d/d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md)
- [`D-PRO-015`](../phase-d/d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md)
- [`G-PRO-016`](g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md)
- [`G-PRO-017`](g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md)
- [`E-PRO-018`](../phase-e/e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md)
- [`B-PRO-019`](../phase-b/b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md)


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
