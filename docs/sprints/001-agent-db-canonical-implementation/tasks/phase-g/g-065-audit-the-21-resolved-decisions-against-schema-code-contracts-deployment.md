---
id: G-065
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
  - A-DEC-001
  - A-DEC-002
  - A-DEC-003
  - A-DEC-004
  - A-DEC-005
  - A-DEC-006
  - A-DEC-007
  - A-DEC-008
  - A-DEC-009
  - A-DEC-010
  - A-DEC-011
  - B-DEC-012
  - B-DEC-013
  - B-DEC-014
  - B-DEC-015
  - B-DEC-016
  - B-DEC-017
  - B-DEC-018
  - B-DEC-019
  - B-DEC-022
  - B-DEC-023
  - B-DEC-024
  - B-DEC-025
  - F-DEC-026
  - F-DEC-027
  - G-DEC-020
  - G-DEC-021
  - G-DEC-028
  - G-DEC-029
  - G-DEC-030
  - G-DEC-031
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

# G-065: Audit all 31 resolved decisions

**Kind:** `verification-aggregate`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Require exactly one current semantic guard for decisions 1 through 31.

## Required dependencies

- [`A-DEC-001`](../phase-a/a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md)
- [`A-DEC-002`](../phase-a/a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md)
- [`A-DEC-003`](../phase-a/a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md)
- [`A-DEC-004`](../phase-a/a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md)
- [`A-DEC-005`](../phase-a/a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md)
- [`A-DEC-006`](../phase-b/b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md)
- [`A-DEC-007`](../phase-e/e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md)
- [`A-DEC-008`](../phase-b/b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md)
- [`A-DEC-009`](../phase-a/a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md)
- [`A-DEC-010`](../phase-b/b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md)
- [`A-DEC-011`](../phase-b/b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md)
- [`B-DEC-012`](../phase-b/b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md)
- [`B-DEC-013`](../phase-d/d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md)
- [`B-DEC-014`](../phase-d/d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md)
- [`B-DEC-015`](../phase-c/c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md)
- [`B-DEC-016`](../phase-f/f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md)
- [`B-DEC-017`](../phase-e/e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md)
- [`B-DEC-018`](../phase-d/d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md)
- [`B-DEC-019`](g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md)
- [`G-DEC-020`](../phase-e/e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md)
- [`G-DEC-021`](../phase-e/e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md)
- [`B-DEC-022`](../phase-b/b-dec-022-pg-boss-is-transport-only-and-is-exactly-pinned-after-protocol.md)
- [`B-DEC-023`](../phase-b/b-dec-023-worker-mutations-require-current-attempt-fencing-and-all-commands-use-on.md)
- [`B-DEC-024`](../phase-b/b-dec-024-external-actions-use-immutable-intent-stable-provider-operation.md)
- [`B-DEC-025`](../phase-b/b-dec-025-preferences-are-soft-context-policies-invariants-and-state-machine-guard.md)
- [`F-DEC-026`](../phase-f/f-dec-026-runtime-ddl-is-prohibited-optional-governed-evolution-uses.md)
- [`F-DEC-027`](../phase-f/f-dec-027-the-baseline-semantic-catalog-is-required-optional-governance-analytics.md)
- [`G-DEC-028`](g-dec-028-semantic-migration-openapi-sdk-and-test-disagreement-blocks-release.md)
- [`G-DEC-029`](g-dec-029-event-hashes-are-baseline-and-external-platform-tenant-case-run-executio.md)
- [`G-DEC-030`](g-dec-030-tenant-isolation-profiles-are-shared-cluster-and-dedicated-database.md)
- [`G-DEC-031`](g-dec-031-opentelemetry-phoenix-is-not-canonical-truth-and-factory-is-a-specialize.md)

## Validation

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
