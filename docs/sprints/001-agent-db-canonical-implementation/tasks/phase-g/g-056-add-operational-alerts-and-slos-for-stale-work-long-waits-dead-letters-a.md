---
id: G-056
phase: G
stage: 7
executionPhase: G
kind: operations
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
  - G-055
unlocks:
  - G-069
  - G-072
  - G-INV-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-056: Add operational alerts and SLOs for stale work, long waits, dead letters, action ambiguity, migration/catalog drift, RLS anomalies, backup/restore, and anchor verification

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `operations`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-055`](g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md), [`G-046`](g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-DEC-019`](g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md), [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md), [`G-NFR-001`](g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md), [`G-NFR-002`](g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md), [`G-NFR-005`](g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md), [`G-NFR-008`](g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md), [`G-NFR-009`](g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md), [`G-NFR-011`](g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md), [`G-NFR-012`](g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md), [`G-PRO-016`](g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md), [`G-PRO-017`](g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md)  
**Canonical source:** `§§29.4, 32 NFR-011`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add operational alerts and SLOs for stale work, long waits, dead letters, action ambiguity, migration/catalog drift, RLS anomalies, backup/restore, and anchor verification. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3292: ### 29.4 Observability
> L3293:
> L3294: Metrics and traces include:
> L3295:
> L3296: - correlation, tenant where policy permits, case, object, task, work, attempt,
> L3297: execution, event, and action IDs;
> L3298: - API latency/errors and authorization denials;
> L3299: - queue lag, claim, heartbeat, expiry, dead-letter, and redrive;
> L3300: - outbox/inbox and dispatch reconciliation;
> L3301: - case age, wait age, stalled cases, task status, and completion failures;
> L3302: - action ambiguity and compensation;
> L3303: - context size/redaction and artifact failures;
> L3304: - schema/catalog drift and migration state;
> L3305: - RLS/security anomalies;
> L3306: - backup/restore and integrity-anchor verification.
> L3307:
> L3308: OpenTelemetry/Phoenix is observability, not canonical business truth.
> L3309:
> L3411: ## 32. Nonfunctional requirements
> L3412:
> L3413: - **NFR-001 Security:** least privilege, fail-closed authorization, audited
> L3414: privilege use, secret redaction, and tenant-negative tests.
> L3415: - **NFR-002 Durability:** committed canonical state survives process, worker,
> L3416: queue, runtime, and deployment restart.
> L3417: - **NFR-003 Integrity:** constraints, hashes, idempotency, fencing, and
> L3418: reconciliation prevent silent contradiction.
> L3419: - **NFR-004 Availability:** no long-running case requires one long-lived process
> L3420: or lease.
> L3421: - **NFR-005 Scalability:** indexes and bounded commands support tenant, case,
> L3422: queue, and time access paths; large bodies are externalized.
> L3423: - **NFR-006 Reproducibility:** agent, model, tool, policy, schema, context,
> L3424: evidence, and code versions are attributable.
> L3425: - **NFR-007 Explainability:** accepted outcomes can be traced through events,
> L3426: evidence, decisions, and policies.
> L3427: - **NFR-008 Privacy:** purpose, classification, retention, redaction, export, and
> L3428: deletion are explicit and testable.
> L3429: - **NFR-009 Portability:** the HTTP/SDK contract is language-neutral; PostgreSQL
> L3430: is the canonical shared backend.
> L3431: - **NFR-010 Maintainability:** forward-only checksummed migrations and generated
> L3432: contracts prevent schema/API drift.
> L3433: - **NFR-011 Observability:** failures, waits, stale work, ambiguity, security,
> L3434: and migration drift are measurable.
> L3435: - **NFR-012 Recovery:** documented RPO/RTO and tested restore/reconciliation.
> L3436:

## Scope

### In scope

- Add operational alerts and SLOs for stale work, long waits, dead letters, action ambiguity, migration/catalog drift, RLS anomalies, backup/restore, and anchor verification.
- The focused validation needed to prove: Injected failure triggers the expected alert without exposing secrets.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Version-controlled deployment, runbook, alert, or release artifact named by the task.
- An executable smoke test or drill proving the operational behavior.
- Redacted evidence suitable for release review.

## Implementation steps

1. Read `§§29.4, 32 NFR-011` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the operator-visible input, output, failure, rollback/recovery, and redaction behavior for: Add operational alerts and SLOs for stale work, long waits, dead letters, action ambiguity, migration/catalog drift, RLS anomalies, backup/restore, and anchor verification.
4. Implement the artifact as version-controlled configuration, automation, runbook, alert, or release metadata.
5. Use dedicated least-privilege credentials and bounded operations with audit evidence.
6. Exercise the procedure in an isolated production-like environment, including one injected failure.
7. Record measurable completion criteria and the exact command/drill result.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Injected failure triggers the expected alert without exposing secrets.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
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
