---
id: G-064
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
  - A-NFR-001
  - A-NFR-002
  - B-NFR-003
  - B-NFR-004
  - C-NFR-005
  - D-NFR-006
  - F-NFR-007
  - G-NFR-008
  - G-NFR-009
  - G-NFR-011
  - G-NFR-012
  - G-NFR-013
  - G-NFR-014
  - G-NFR-015
  - G-NFR-016
  - G-NFR-017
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

# G-064: Verify all 17 nonfunctional requirements

**Kind:** `verification-aggregate`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Require exactly one measured or executable trace for NFR-001 through NFR-017.

## Required dependencies

- [`A-NFR-001`](g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md)
- [`A-NFR-002`](g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md)
- [`B-NFR-003`](../phase-d/d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md)
- [`B-NFR-004`](../phase-c/c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md)
- [`C-NFR-005`](g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md)
- [`D-NFR-006`](../phase-d/d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md)
- [`F-NFR-007`](../phase-d/d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md)
- [`G-NFR-008`](g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md)
- [`G-NFR-009`](g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md)
- [`G-NFR-010`](../phase-a/a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md)
- [`G-NFR-011`](g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md)
- [`G-NFR-012`](g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md)
- [`G-NFR-013`](g-nfr-013-quota-occupancy-and-budget-races-never-over-admit-across-api-replicas.md)
- [`G-NFR-014`](g-nfr-014-canonical-encoding-deterministic-attribution-and-stream-lock-order-idemp.md)
- [`G-NFR-015`](g-nfr-015-platform-tenant-case-run-execution-stream-roots-are-externally-anchored-.md)
- [`G-NFR-016`](g-nfr-016-supported-tenant-schema-count-catalog-size-migration-fan-out-window-back.md)
- [`G-NFR-017`](g-nfr-017-semantic-specification-migrations-schema-snapshots-openapi-sdk-fixtures-.md)

## Validation

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
