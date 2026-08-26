---
id: D-010
phase: D
stage: 5
executionPhase: D
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-029
unlocks:
  - D-011
  - D-014
  - D-022
  - D-056
  - D-064
  - D-API-001
  - D-DB-006
  - D-DB-007
  - D-DB-008
  - D-QA-024
  - D-QA-025
  - D-QA-026
  - D-QA-027
  - D-QA-028
  - D-QA-029
  - D-QA-030
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-010: Create stable `context_policies` and immutable `context_policy_versions`

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.2 Context items, policy resolution, manifests, and compiled snapshots  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-011`](d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md), [`D-014`](d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md), [`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md), [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md), [`D-API-001`](d-api-001-implement-http-resource-v1-context-items.md), [`D-DB-006`](d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md), [`D-DB-007`](d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md), [`D-DB-008`](d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md), [`D-FR-027`](d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md), [`D-QA-024`](d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md), [`D-QA-025`](d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md), [`D-QA-026`](d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md), [`D-QA-027`](d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md), [`D-QA-028`](d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md), [`D-QA-029`](d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md), [`D-QA-030`](d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md)  
**Canonical source:** `§13.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create stable `context_policies` and immutable `context_policy_versions`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1335: ### 13.3 Context policies
> L1336:
> L1337: `context_policies` provides stable identity and immutable
> L1338: `context_policy_versions` define:
> L1339:
> L1340: - mandatory and excluded authority classes;
> L1341: - selection, ranking, recency, and diversity rules;
> L1342: - redaction and classification rules;
> L1343: - token/byte budgets and reserved sections;
> L1344: - live-reference and historical-mode behavior;
> L1345: - required unresolved signals, decisions, instructions, and evidence;
> L1346: - compiler compatibility and tests.
> L1347:
> L1348: `context_policy_bindings` scopes an exact version to tenants, organizations,
> L1349: workspaces, case/task/object types and instances, agents/agent versions, tools,
> L1350: or execution triggers. A binding records priority, validity, mandatory/overlay
> L1351: mode, and provenance.
> L1352:
> L1353: Primary binding scope order is explicit:
> L1354:
> L1355: 1. exact execution trigger;
> L1356: 2. task instance;
> L1357: 3. case instance;
> L1358: 4. object instance;
> L1359: 5. agent version;
> L1360: 6. agent;
> L1361: 7. task type;
> L1362: 8. case type;
> L1363: 9. object type;
> L1364: 10. workspace;
> L1365: 11. organization;
> L1366: 12. tenant;
> L1367: 13. platform.
> L1368:
> L1369: The first rank containing a valid primary binding wins; highest explicit
> L1370: priority applies only among bindings at that identical rank. Different primary
> L1371: versions tied at the same rank and priority fail closed—binding ID never chooses
> L1372: security-affecting behavior. Module-defined scope kinds must declare their rank
> L1373: in the signed module.
> L1374:
> L1375: All applicable mandatory overlays compose: classification/redaction takes the
> L1376: most restrictive result, budgets take the minimum, mandatory inclusions union,
> L1377: and an exclusion cannot remove a mandatory authority item. An unresolved hard
> L1378: conflict fails closed and creates attention. Published versions are immutable
> L1379: and cataloged. Every manifest and compiled snapshot records the complete ordered
> L1380: set of resolved context-policy/binding versions and the resolution hash.
> L1381:

## Scope

### In scope

- Coordinate and verify: Create stable `context_policies` and immutable `context_policy_versions`.
- The focused validation needed to prove: Versions encode authority selection, ranking, recency, diversity, redaction, classification, budgets, modes, inclusions, compatibility, and tests.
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

1. Read `§13.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Versions encode authority selection, ranking, recency, diversity, redaction, classification, budgets, modes, inclusions, compatibility, and tests.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-DB-004`](d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md)
- [`D-DB-005`](d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md)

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
