---
id: G-063
phase: G
stage: 7
executionPhase: G
kind: verification-aggregate
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-FR-001
  - A-FR-002
  - A-FR-003
  - A-FR-004
  - A-FR-005
  - A-FR-006
  - A-FR-007
  - A-FR-008
  - A-FR-009
  - A-FR-010
  - A-FR-011
  - A-FR-012
  - A-FR-013
  - A-FR-014
  - A-FR-015
  - B-FR-016
  - B-FR-017
  - B-FR-018
  - B-FR-020
  - B-FR-021
  - B-FR-049
  - B-FR-050
  - B-FR-051
  - B-FR-052
  - B-FR-053
  - B-FR-054
  - B-FR-055
  - B-FR-056
  - B-FR-057
  - B-FR-058
  - B-FR-059
  - B-FR-060
  - B-FR-061
  - C-FR-019
  - C-FR-022
  - C-FR-023
  - C-FR-024
  - C-FR-025
  - C-FR-026
  - C-FR-027
  - C-FR-028
  - C-FR-029
  - C-FR-030
  - D-FR-031
  - D-FR-032
  - D-FR-033
  - F-FR-034
  - F-FR-035
  - F-FR-036
  - F-FR-037
  - F-FR-038
  - F-FR-039
  - F-FR-040
  - F-FR-041
  - G-FR-042
  - G-FR-043
  - G-FR-044
  - G-FR-045
  - G-FR-046
  - G-FR-047
  - G-FR-048
  - G-FR-062
  - G-FR-063
  - G-FR-064
  - G-FR-065
unlocks:
  - G-069
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-063: Verify all 65 functional requirements

**Kind:** `verification-aggregate`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `7`
**Track/profile:** `hosted`
**Optional:** `no`
**Owning Stage gate:** `G-072`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Require exactly one executable trace and passing implementation evidence for FR-001 through FR-065.

## Required dependencies

- [`A-FR-001`](../phase-a/a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md)
- [`A-FR-002`](../phase-a/a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md)
- [`A-FR-003`](../phase-a/a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md)
- [`A-FR-004`](../phase-a/a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md)
- [`A-FR-005`](../phase-a/a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md)
- [`A-FR-006`](../phase-b/b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md)
- [`A-FR-007`](../phase-b/b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md)
- [`A-FR-008`](../phase-b/b-fr-008-trace-and-prove-fr-008-store-current-case-projection-immutable-state-ver.md)
- [`A-FR-009`](../phase-b/b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md)
- [`A-FR-010`](../phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md)
- [`A-FR-011`](../phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md)
- [`A-FR-012`](../phase-d/d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md)
- [`A-FR-013`](../phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md)
- [`A-FR-014`](../phase-d/d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md)
- [`A-FR-015`](../phase-d/d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md)
- [`B-FR-016`](../phase-b/b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md)
- [`B-FR-017`](../phase-b/b-fr-017-trace-and-prove-fr-017-separate-work-dispatch-attempt-and-execution-iden.md)
- [`B-FR-018`](../phase-b/b-fr-018-trace-and-prove-fr-018-claim-work-atomically-with-a-unique-attempt-token.md)
- [`C-FR-019`](../phase-c/c-fr-019-reject-every-stale-worker-originated-mutation.md)
- [`B-FR-020`](../phase-b/b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md)
- [`B-FR-021`](../phase-b/b-fr-021-trace-and-prove-fr-021-retry-and-dead-letter-transport-without-making-qu.md)
- [`C-FR-022`](../phase-c/c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md)
- [`C-FR-023`](../phase-d/d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md)
- [`C-FR-024`](../phase-d/d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md)
- [`C-FR-025`](../phase-d/d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md)
- [`C-FR-026`](../phase-c/c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md)
- [`C-FR-027`](../phase-d/d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md)
- [`C-FR-028`](../phase-c/c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md)
- [`C-FR-029`](../phase-c/c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md)
- [`C-FR-030`](../phase-c/c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md)
- [`D-FR-031`](../phase-d/d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md)
- [`D-FR-032`](../phase-d/d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md)
- [`D-FR-033`](../phase-d/d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md)
- [`F-FR-034`](../phase-e/e-fr-034-trace-and-prove-fr-034-maintain-an-agent-readable-semantic-schema-column.md)
- [`F-FR-035`](../phase-e/e-fr-035-trace-and-prove-fr-035-install-signed-versioned-tenant-modules.md)
- [`F-FR-036`](../phase-f/f-fr-036-trace-and-prove-fr-036-allow-agent-proposed-schema-changes-through-scrat.md)
- [`F-FR-037`](../phase-f/f-fr-037-trace-and-prove-fr-037-prevent-runtime-ddl-on-persistent-production-sche.md)
- [`F-FR-038`](../phase-e/e-fr-038-trace-and-prove-fr-038-import-raw-data-idempotently-with-quarantine-and.md)
- [`F-FR-039`](../phase-e/e-fr-039-trace-and-prove-fr-039-build-derived-analytics-without-write-authority-o.md)
- [`F-FR-040`](../phase-e/e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md)
- [`F-FR-041`](../phase-e/e-fr-041-trace-and-prove-fr-041-store-learnings-as-governed-proposals-never-silen.md)
- [`G-FR-042`](g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md)
- [`G-FR-043`](g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md)
- [`G-FR-044`](g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md)
- [`G-FR-045`](g-fr-045-trace-and-prove-fr-045-keep-queue-core-migration-and-backup-credentials.md)
- [`G-FR-046`](g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md)
- [`G-FR-047`](g-fr-047-trace-and-prove-fr-047-support-hosted-standalone-local-and-dedicated-dep.md)
- [`G-FR-048`](g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md)
- [`B-FR-049`](../phase-b/b-fr-049-preserve-publisher-key-stable-key-as-the-stable-external-definition-iden.md)
- [`B-FR-050`](../phase-b/b-fr-050-bind-every-tenant-installation-to-one-operational-agent-principal-and-ev.md)
- [`B-FR-051`](../phase-b/b-fr-051-authenticate-shared-pool-workers-without-prior-tenant-context-and-derive.md)
- [`B-FR-052`](../phase-b/b-fr-052-represent-every-run-as-a-case-less-or-case-linked-control-object-distinc.md)
- [`B-FR-053`](../phase-b/b-fr-053-use-run-access-grants-as-the-exclusive-run-acl-and-compose-it-with-event.md)
- [`B-FR-054`](../phase-b/b-fr-054-reserve-usage-window-quota-and-active-run-occupancy-atomically-in-indepe.md)
- [`B-FR-055`](../phase-b/b-fr-055-reserve-and-settle-worst-case-model-call-tokens-cost-with-immutable-inte.md)
- [`B-FR-056`](../phase-b/b-fr-056-accept-a-query-by-atomically-creating-run-grant-reservations-work-dispat.md)
- [`B-FR-057`](../phase-b/b-fr-057-enforce-run-only-task-only-and-run-plus-task-parent-case-and-publication.md)
- [`B-FR-058`](../phase-b/b-fr-058-require-every-production-execution-to-inherit-constrained-case-task-run-.md)
- [`B-FR-059`](../phase-b/b-fr-059-support-platform-and-tenant-events-in-one-envelope-typed-platform-attrib.md)
- [`B-FR-060`](../phase-b/b-fr-060-publish-stable-type-identities-and-immutable-versions-under-one-platform.md)
- [`B-FR-061`](../phase-b/b-fr-061-keep-inbox-receipt-case-intake-resolver-candidates-signals-and-bulk-inge.md)
- [`G-FR-062`](g-fr-062-synchronize-external-identity-commercial-desired-state-through-monotonic.md)
- [`G-FR-063`](g-fr-063-expose-v1-queries-v1-runs-publication-install-deploy-pool-resources-gran.md)
- [`G-FR-064`](g-fr-064-keep-the-public-gateway-product-authentication-marketplace-ui-and-billin.md)
- [`G-FR-065`](g-fr-065-advertise-one-baseline-capability-profile-and-return-capability-not-inst.md)

## Validation

FR-065 cannot close from prose or an advertised flag alone. Its executable dependency must always include baseline database introspection, runtime-DDL denial, and exact command/HTTP `capability_not_installed` fixtures. Selected-profile positive suites run conditionally only for profiles present in the verified release manifest and must prove selected-family-only installation plus migration/catalog/snapshot/OpenAPI/SDK/test agreement.

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
