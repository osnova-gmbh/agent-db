---
id: G-042
phase: G
stage: 7
executionPhase: G
kind: integration
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - G-041
unlocks:
  - G-069
  - G-072
  - G-QA-006
  - G-QA-007
  - G-QA-008
  - G-QA-009
  - G-QA-010
  - G-QA-011
  - G-QA-012
  - G-QA-013
  - G-QA-014
  - G-QA-016
  - G-QA-017
  - G-QA-018
  - G-QA-019
  - G-QA-020
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-042: Implement request, approve, issue, use-audit, expire, and revoke access commands with distinct capabilities

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-FR-048`](g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md), [`G-QA-006`](g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md), [`G-QA-007`](g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md), [`G-QA-008`](g-qa-008-verify-missing-request-context-fails-closed.md), [`G-QA-009`](g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md), [`G-QA-010`](g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md), [`G-QA-011`](g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md), [`G-QA-012`](g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md), [`G-QA-013`](g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md), [`G-QA-014`](g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md), [`G-QA-015`](g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md), [`G-QA-016`](g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md), [`G-QA-017`](g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md), [`G-QA-018`](g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md), [`G-QA-019`](g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md), [`G-QA-020`](g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md)  
**Canonical source:** `§§22.5, 23.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement request, approve, issue, use-audit, expire, and revoke access commands with distinct capabilities. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2643: ### 22.5 Access requests and temporary grants
> L2644:
> L2645: When a principal lacks required access, it may create an `access_request`
> L2646: identifying:
> L2647:
> L2648: - requested capability, object/case/artifact scope, and purpose;
> L2649: - requested duration and least privilege;
> L2650: - originating task, attempt, and execution;
> L2651: - data classification and policy context;
> L2652: - required approver and separation-of-duty rule.
> L2653:
> L2654: A dedicated grant broker may issue a `temporary_grant` only after approval. The
> L2655: grant records exact scope, issuer, policy version, validity, use limits, and
> L2656: revocation. It expires automatically, is checked at command time, and emits
> L2657: audit events on issue, use, expiry, and revocation.
> L2658:
> L2659: The requester, approving principal, and grant broker are distinct capabilities.
> L2660: An agent cannot approve or issue its own grant.
> L2661:
> L2810: ### 23.8 Governance
> L2811:
> L2812: - `submit_schema_change`, `submit_schema_revision`;
> L2813: - `record_schema_validation`;
> L2814: - `approve_schema_revision`;
> L2815: - coordinator/executor-only migration and catalog-refresh commands;
> L2816: - `record_evaluation`, `propose_learning`, `request_learning_review`,
> L2817: `accept_learning`, `reject_learning`, `supersede_learning`,
> L2818: `start_learning_experiment`, `complete_learning_experiment`,
> L2819: `start_learning_rollout`,
> L2820: `pause_learning_rollout`, `resume_learning_rollout`,
> L2821: `complete_learning_rollout`;
> L2822: - `request_access`, `approve_access`, `issue_temporary_grant`,
> L2823: `revoke_temporary_grant`;
> L2824: - `install_module`, `upgrade_module`, `disable_module`.
> L2825:
> L2826: Every lifecycle command requires expected version where applicable, idempotency,
> L2827: authorization/policy evaluation, immutable event emission, and atomic
> L2828: outbox/timer writes. Corresponding queries apply the same effective-access
> L2829: policy as commands.
> L2830:

## Scope

### In scope

- Coordinate and verify: Implement request, approve, issue, use-audit, expire, and revoke access commands with distinct capabilities.
- The focused validation needed to prove: Requester cannot approve/issue its own grant and expiry fails immediately.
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

1. Read `§§22.5, 23.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Requester cannot approve/issue its own grant and expiry fails immediately.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-CMD-001`](g-cmd-001-implement-database-command-request-access.md)
- [`G-CMD-002`](g-cmd-002-implement-database-command-approve-access.md)
- [`G-CMD-003`](g-cmd-003-implement-database-command-issue-temporary-grant.md)
- [`G-CMD-004`](g-cmd-004-implement-database-command-revoke-temporary-grant.md)
- [`G-API-001`](g-api-001-implement-http-resource-v1-access-requests.md)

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
