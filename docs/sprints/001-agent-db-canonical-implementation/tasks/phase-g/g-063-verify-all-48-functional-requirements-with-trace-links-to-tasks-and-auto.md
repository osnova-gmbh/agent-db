# G-063: Verify all 48 functional requirements with trace links to tasks and automated tests

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-062`](g-062-complete-an-isolated-restore-drill-against-the-canary-release.md)  
**Unlocks:** [`G-065`](g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§31`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Verify all 48 functional requirements with trace links to tasks and automated tests. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3327: ## 31. Functional requirements
> L3328: 
> L3329: ### Identity, objects, and cases
> L3330: 
> L3331: - **FR-001:** Register, suspend, restore, and tombstone tenants idempotently.
> L3332: - **FR-002:** Represent organization hierarchy and scoped memberships without
> L3333:   equating organization with tenant.
> L3334: - **FR-003:** Create workspaces and enforce workspace-scoped authorization.
> L3335: - **FR-004:** Register immutable agent and tool versions.
> L3336: - **FR-005:** Register selected first-class objects while preserving typed
> L3337:   relational state.
> L3338: - **FR-006:** Represent every case as a business object.
> L3339: - **FR-007:** Relate a case to multiple typed business objects.
> L3340: - **FR-008:** Store current case projection, immutable state versions, and
> L3341:   ordered events.
> L3342: - **FR-009:** Support explicit case completion, cancellation, and reopen.
> L3343: 
> L3344: ### Events, traces, and evidence
> L3345: 
> L3346: - **FR-010:** Append an immutable event with actor, time, schema, hash,
> L3347:   correlation, and causation.
> L3348: - **FR-011:** Attribute one event to multiple objects.
> L3349: - **FR-012:** Allocate authoritative per-case and per-execution sequence.
> L3350: - **FR-013:** Preserve immutable model/tool/action/context evidence without
> L3351:   storing hidden chain-of-thought.
> L3352: - **FR-014:** Correct historical facts only through superseding records/events.
> L3353: - **FR-015:** Verify anchored stream integrity.
> L3354: 
> L3355: ### Work and coordination
> L3356: 
> L3357: - **FR-016:** Create tasks and cycle-free dependencies.
> L3358: - **FR-017:** Separate work, dispatch, attempt, and execution identity.
> L3359: - **FR-018:** Claim work atomically with a unique attempt token.
> L3360: - **FR-019:** Reject every stale worker-originated mutation.
> L3361: - **FR-020:** Park work without retaining a worker or active lease.
> L3362: - **FR-021:** Retry and dead-letter transport without making queue state case
> L3363:   truth.
> L3364: - **FR-022:** Resume from checkpoints and current canonical state.
> L3365: 
> L3366: ### Context and collaboration
> L3367: 
> L3368: - **FR-023:** Store provenance-aware context items and links.
> L3369: - **FR-024:** Compile an authorized, budgeted immutable context manifest.
> L3370: - **FR-025:** Record the exact rendered input and hash.
> L3371: - **FR-026:** Store structured communications, waits, signals, decisions,
> L3372:   attention, and handoffs.
> L3373: - **FR-027:** Enforce classification and case/object access during retrieval.
> L3374: 
> L3375: ### Rules and effects
> L3376: 
> L3377: - **FR-028:** Distinguish preferences from enforceable policies and invariants.
> L3378: - **FR-029:** Enforce versioned state-machine transitions.
> L3379: - **FR-030:** Normalize database, policy, tool, and provider feedback into
> L3380:   signals.
> L3381: - **FR-031:** Persist external-action intent before provider dispatch.
> L3382: - **FR-032:** Represent `unknown`, reconciliation, and compensation explicitly.
> L3383: - **FR-033:** Keep secrets outside ordinary database strings and trace payloads.
> L3384: 
> L3385: ### Schema, ingestion, and learning
> L3386: 
> L3387: - **FR-034:** Maintain an agent-readable semantic schema/column catalog.
> L3388: - **FR-035:** Install signed versioned tenant modules.
> L3389: - **FR-036:** Allow agent-proposed schema changes through scratch, judge,
> L3390:   approval, and restricted execution.
> L3391: - **FR-037:** Prevent runtime DDL on persistent production schemas.
> L3392: - **FR-038:** Import raw data idempotently with quarantine and reconciliation.
> L3393: - **FR-039:** Build derived analytics without write authority over canonical
> L3394:   state.
> L3395: - **FR-040:** Evaluate complete cases and preserve versioned evidence.
> L3396: - **FR-041:** Store learnings as governed proposals, never silent mutation.
> L3397: 
> L3398: ### Security and compatibility
> L3399: 
> L3400: - **FR-042:** Enforce forced RLS on every shared tenant table.
> L3401: - **FR-043:** Derive request tenant/principal from trusted authentication.
> L3402: - **FR-044:** Enforce case/object/capability policy in addition to RLS.
> L3403: - **FR-045:** Keep queue, core, migration, and backup credentials separate.
> L3404: - **FR-046:** Preserve compatible Cogit SDK serialization and legacy facade
> L3405:   behavior.
> L3406: - **FR-047:** Support hosted, standalone, local, and dedicated deployment with
> L3407:   one semantic contract.
> L3408: - **FR-048:** Request, approve, issue, expire, and revoke temporary access
> L3409:   without self-grant.
> L3410: 

## Scope

### In scope

- Coordinate and verify: Verify all 48 functional requirements with trace links to tasks and automated tests.
- The focused validation needed to prove: FR-001 through FR-048 each have at least one passing implementation and test reference.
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

1. Read `§31` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] FR-001 through FR-048 each have at least one passing implementation and test reference.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-FR-001`](../phase-a/a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md)
- [`A-FR-002`](../phase-a/a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md)
- [`A-FR-003`](../phase-a/a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md)
- [`A-FR-004`](../phase-a/a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md)
- [`A-FR-005`](../phase-a/a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md)
- [`B-FR-006`](../phase-b/b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md)
- [`B-FR-007`](../phase-b/b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md)
- [`B-FR-008`](../phase-b/b-fr-008-trace-and-prove-fr-008-store-current-case-projection-immutable-state-ver.md)
- [`B-FR-009`](../phase-b/b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md)
- [`D-FR-010`](../phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md)
- [`D-FR-011`](../phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md)
- [`D-FR-012`](../phase-d/d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md)
- [`D-FR-013`](../phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md)
- [`D-FR-014`](../phase-d/d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md)
- [`D-FR-015`](../phase-d/d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md)
- [`B-FR-016`](../phase-b/b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md)
- [`B-FR-017`](../phase-b/b-fr-017-trace-and-prove-fr-017-separate-work-dispatch-attempt-and-execution-iden.md)
- [`B-FR-018`](../phase-b/b-fr-018-trace-and-prove-fr-018-claim-work-atomically-with-a-unique-attempt-token.md)
- [`B-FR-019`](../phase-b/b-fr-019-trace-and-prove-fr-019-reject-every-stale-worker-originated-mutation.md)
- [`B-FR-020`](../phase-b/b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md)
- [`B-FR-021`](../phase-b/b-fr-021-trace-and-prove-fr-021-retry-and-dead-letter-transport-without-making-qu.md)
- [`C-FR-022`](../phase-c/c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md)
- [`D-FR-023`](../phase-d/d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md)
- [`D-FR-024`](../phase-d/d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md)
- [`D-FR-025`](../phase-d/d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md)
- [`C-FR-026`](../phase-c/c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md)
- [`D-FR-027`](../phase-d/d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md)
- [`C-FR-028`](../phase-c/c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md)
- [`C-FR-029`](../phase-c/c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md)
- [`C-FR-030`](../phase-c/c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md)
- [`D-FR-031`](../phase-d/d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md)
- [`D-FR-032`](../phase-d/d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md)
- [`D-FR-033`](../phase-d/d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md)
- [`E-FR-034`](../phase-e/e-fr-034-trace-and-prove-fr-034-maintain-an-agent-readable-semantic-schema-column.md)
- [`E-FR-035`](../phase-e/e-fr-035-trace-and-prove-fr-035-install-signed-versioned-tenant-modules.md)
- [`F-FR-036`](../phase-f/f-fr-036-trace-and-prove-fr-036-allow-agent-proposed-schema-changes-through-scrat.md)
- [`F-FR-037`](../phase-f/f-fr-037-trace-and-prove-fr-037-prevent-runtime-ddl-on-persistent-production-sche.md)
- [`E-FR-038`](../phase-e/e-fr-038-trace-and-prove-fr-038-import-raw-data-idempotently-with-quarantine-and.md)
- [`E-FR-039`](../phase-e/e-fr-039-trace-and-prove-fr-039-build-derived-analytics-without-write-authority-o.md)
- [`E-FR-040`](../phase-e/e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md)
- [`E-FR-041`](../phase-e/e-fr-041-trace-and-prove-fr-041-store-learnings-as-governed-proposals-never-silen.md)
- [`G-FR-042`](g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md)
- [`G-FR-043`](g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md)
- [`G-FR-044`](g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md)
- [`G-FR-045`](g-fr-045-trace-and-prove-fr-045-keep-queue-core-migration-and-backup-credentials.md)
- [`G-FR-046`](g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md)
- [`G-FR-047`](g-fr-047-trace-and-prove-fr-047-support-hosted-standalone-local-and-dedicated-dep.md)
- [`G-FR-048`](g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md)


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
