# G-057: Run the full tenant/authorization negative matrix, including lifecycle, default workspace, grants, out-of-band write, disabled-or-enabled direct SQL, and multi-object event redaction

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-091`](../phase-a/a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md)  
**Unlocks:** [`G-061`](g-061-complete-an-independent-least-privilege-rls-security-definer-secret-clas.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§33.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Run the full tenant/authorization negative matrix, including lifecycle, default workspace, grants, out-of-band write, disabled-or-enabled direct SQL, and multi-object event redaction. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3448: ### 33.2 Tenant and authorization tests
> L3449: 
> L3450: - A second tenant cannot discover, read, mutate, infer existence, or link any
> L3451:   first tenant row.
> L3452: - Application roles are non-superuser, non-owner, and non-`BYPASSRLS`.
> L3453: - Missing request context fails closed.
> L3454: - A provisioning/suspended tenant cannot claim or execute work.
> L3455: - Tenant lifecycle rejects stale source revisions and invalid transitions;
> L3456:   restore requires a higher revision and successful reprovision checks.
> L3457: - The active default workspace cannot be suspended/retired/deleted without an
> L3458:   atomic same-tenant active replacement.
> L3459: - Caller-supplied tenant IDs cannot change authenticated scope.
> L3460: - Organization/workspace membership cannot bypass case/object permission.
> L3461: - Revoked participant, capability, tool grant, or attempt immediately loses
> L3462:   mutation authority.
> L3463: - Principal, agent, and agent-version mismatches are rejected by
> L3464:   tenant-preserving constraints.
> L3465: - Artifact classification and separation of duty are negatively tested.
> L3466: - An access requester cannot approve or issue its own temporary grant, and an
> L3467:   expired grant fails immediately.
> L3468: - `case.out_of_band_write` is denied unless explicitly case-scoped, approved,
> L3469:   current, and audited.
> L3470: - Direct SQL sees only the same purpose/classification/object scope authorized
> L3471:   for its accountable principal; tenant membership alone reveals nothing.
> L3472: - A multi-object event does not leak hidden objects or payload fields through a
> L3473:   visible object link.
> L3474: 

## Scope

### In scope

- Coordinate and verify: Run the full tenant/authorization negative matrix, including lifecycle, default workspace, grants, out-of-band write, disabled-or-enabled direct SQL, and multi-object event redaction.
- The focused validation needed to prove: Every bullet in §33.2 passes; a disabled direct-SQL profile exposes no login, while an enabled profile must separately pass G-044.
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

1. Read `§33.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Every bullet in §33.2 passes; a disabled direct-SQL profile exposes no login, while an enabled profile must separately pass G-044.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-QA-006`](g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md)
- [`G-QA-007`](g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md)
- [`G-QA-008`](g-qa-008-verify-missing-request-context-fails-closed.md)
- [`G-QA-009`](g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md)
- [`G-QA-010`](g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md)
- [`G-QA-011`](g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md)
- [`G-QA-012`](g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md)
- [`G-QA-013`](g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md)
- [`G-QA-014`](g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md)
- [`G-QA-015`](g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md)
- [`G-QA-016`](g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md)
- [`G-QA-017`](g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md)
- [`G-QA-018`](g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md)
- [`G-QA-019`](g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md)
- [`G-QA-020`](g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md)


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
