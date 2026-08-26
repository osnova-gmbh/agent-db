---
id: G-066
phase: G
stage: 7
executionPhase: G
kind: verification
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-046
  - G-047
  - G-053
  - G-058
  - G-062
unlocks:
  - G-068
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

# G-066: Measure and publish the tenant-schema operational envelope

**Phase:** G — hosted migration and hardening
**Kind:** `verification`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`G-046`](g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md), [`G-047`](g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md), [`G-053`](g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md), [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md), [`G-062`](g-062-complete-an-isolated-restore-drill-against-the-canary-release.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-070`](g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)
**Canonical source:** AgentDb specification `1.1`, `§27`, `§33.9`, `§34 Stage 7`, `NFR-016`

## Objective

Measure and publish the supported per-tenant-schema operational envelope. State tested limits, not estimates, for catalog size, migration fan-out and completion window, restore time, and failure isolation.

## Required evidence

- Record dataset, tenant-schema count, catalog size, migration version, concurrency, topology, commands, UTC duration, and raw report checksums.
- Measure migration fan-out and completion time at the published limit, including bounded retry and one deliberately failing tenant.
- Prove the failing tenant cannot corrupt or indefinitely block successful tenants or change their authoritative writer.
- Measure backup restore and recovery-read-only reconciliation at the same envelope against the published RPO/RTO.
- Publish dedicated-database and sharded-control-plane fallback thresholds and the operator trigger when any limit is approached or exceeded.
- Keep external credentials, commercial desired state, public gateway/UI/authentication, marketplace, and billing transactions outside AgentDb state.

## Acceptance

- [ ] Migration fan-out/window, restore, and failure-isolation results are reproducible and checksummed.
- [ ] Supported limits and dedicated/sharded fallback thresholds are published together and agree with deployment and recovery runbooks.
- [ ] [`G-QA-049`](g-qa-049-verify-publication-of-the-supported-tenant-schema-operational-envelope.md) fails if a limit, measurement, fallback trigger, or raw artifact is absent.
- [ ] A threshold breach blocks Stage 7 rather than silently weakening the supported envelope.

## Validation and handoff

Record commands, exit codes, measured values, artifact checksums, topology, failure injection, and the published envelope consumed by G-069, G-070, G-QA-049, and G-072.
