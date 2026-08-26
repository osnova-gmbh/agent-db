---
id: G-057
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
  - G-QA-015
  - G-QA-046
  - G-QA-047
unlocks:
  - G-061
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

# G-057: Run the tenant authorization and run-grant negative matrix

**Kind:** `verification-aggregate`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Run route mismatch and both run-grant scope behaviors, including nonleaking denial and absence of forbidden grant rows.

## Required dependencies

- [`G-QA-015`](g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md)
- [`G-QA-046`](g-qa-046-generic-capability-temporary-object-grants-reject-run-scope.md)
- [`G-QA-047`](g-qa-047-an-approved-run-scoped-access-request-can-create-only-a-bounded-run-acce.md)

## Validation

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
