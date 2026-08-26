---
id: G-067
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
  - A-PRO-001
  - A-PRO-002
  - A-PRO-003
  - A-PRO-004
  - A-PRO-005
  - A-PRO-006
  - A-PRO-007
  - A-PRO-008
  - A-PRO-009
  - A-PRO-010
  - B-PRO-011
  - B-PRO-012
  - B-PRO-013
  - B-PRO-014
  - B-PRO-015
  - B-PRO-016
  - B-PRO-017
  - B-PRO-018
  - B-PRO-019
  - B-PRO-020
  - B-PRO-021
  - B-PRO-022
  - B-PRO-023
  - C-PRO-030
  - D-PRO-024
  - D-PRO-025
  - D-PRO-026
  - F-PRO-027
  - F-PRO-028
  - F-PRO-029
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

# G-067: Enforce all 30 design prohibitions

**Kind:** `verification-aggregate`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Require exactly one negative architecture or contract check for prohibitions 1 through 30.

## Required dependencies

- [`A-PRO-001`](../phase-b/b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md)
- [`A-PRO-002`](../phase-a/a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md)
- [`A-PRO-003`](../phase-a/a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md)
- [`A-PRO-004`](../phase-a/a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md)
- [`A-PRO-005`](../phase-a/a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md)
- [`A-PRO-006`](../phase-a/a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md)
- [`A-PRO-007`](../phase-a/a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md)
- [`A-PRO-008`](../phase-a/a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md)
- [`A-PRO-009`](../phase-a/a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md)
- [`A-PRO-010`](../phase-a/a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md)
- [`B-PRO-011`](../phase-f/f-pro-011-enforce-prohibition-11-agentdb-must-not-grant-ordinary-agents-direct-pro.md)
- [`B-PRO-012`](../phase-c/c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md)
- [`B-PRO-013`](../phase-b/b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md)
- [`B-PRO-014`](../phase-d/d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md)
- [`B-PRO-015`](../phase-d/d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md)
- [`B-PRO-016`](g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md)
- [`B-PRO-017`](g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md)
- [`B-PRO-018`](../phase-e/e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md)
- [`B-PRO-019`](../phase-b/b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md)
- [`B-PRO-020`](../phase-b/b-pro-020-agentdb-must-not-trust-caller-supplied-tenant-identity.md)
- [`B-PRO-021`](../phase-b/b-pro-021-agentdb-must-not-grant-ordinary-agents-direct-protected-table-dml-or-run.md)
- [`B-PRO-022`](../phase-b/b-pro-022-agentdb-must-not-use-prompts-as-security-or-policy-enforcement.md)
- [`B-PRO-023`](../phase-b/b-pro-023-agentdb-must-not-let-a-stale-worker-mutate-through-another-endpoint.md)
- [`D-PRO-024`](../phase-d/d-pro-024-agentdb-must-not-expose-provider-secrets-in-database-strings-or-traces.md)
- [`D-PRO-025`](../phase-d/d-pro-025-agentdb-must-not-treat-telemetry-or-vendor-queue-tables-as-canonical-his.md)
- [`D-PRO-026`](../phase-d/d-pro-026-agentdb-must-not-dual-write-canonical-resources-independently.md)
- [`F-PRO-027`](../phase-f/f-pro-027-agentdb-must-not-treat-an-unaccepted-optional-capability-s-aspirational-.md)
- [`F-PRO-028`](../phase-f/f-pro-028-agentdb-must-not-fabricate-migration-history.md)
- [`F-PRO-029`](../phase-f/f-pro-029-agentdb-must-not-silently-apply-learnings-or-schema-changes.md)
- [`C-PRO-030`](../phase-c/c-pro-030-agentdb-must-not-equate-a-user-facing-case-with-a-permanent-agent-identi.md)

## Validation

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
