---
id: G-069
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
  - G-037
  - G-038
  - G-039
  - G-040
  - G-041
  - G-042
  - G-045
  - G-046
  - G-047
  - G-048
  - G-049
  - G-050
  - G-051
  - G-052
  - G-053
  - G-054
  - G-055
  - G-056
  - G-057
  - G-058
  - G-059
  - G-060
  - G-061
  - G-062
  - G-063
  - G-064
  - G-065
  - G-066
  - G-067
  - G-068
unlocks:
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-069: Publish backup/restore/upgrade/verification runbooks, compatibility horizon, security profile, and release notes

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `operations`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-037`](g-037-publish-the-complete-versioned-release-bundle-with-images-migrations-pin.md), [`G-038`](g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md), [`G-039`](g-039-document-and-enforce-that-sqlite-is-only-a-disposable-cache-test-export.md), [`G-040`](g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md), [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md), [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md), [`G-045`](g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md), [`G-046`](g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md), [`G-047`](g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md), [`G-048`](g-048-align-object-store-versioning-retention-and-encryption-key-recovery-with.md), [`G-049`](g-049-start-restored-installations-in-recovery-read-only-mode-with-all-dispatc.md), [`G-050`](g-050-reconcile-in-flight-actions-queue-dispatch-inbox-outbox-object-store-has.md), [`G-051`](g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md), [`G-052`](g-052-implement-independent-retention-schedules-for-events-artifacts-traces-ra.md), [`G-053`](g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md), [`G-054`](g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md), [`G-055`](g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md), [`G-056`](g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md), [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md), [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md), [`G-059`](g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md), [`G-060`](g-060-execute-a-canary-tenant-cutover-and-observe-the-configured-reconciliatio.md), [`G-061`](g-061-complete-an-independent-least-privilege-rls-security-definer-secret-clas.md), [`G-062`](g-062-complete-an-isolated-restore-drill-against-the-canary-release.md), [`G-063`](g-063-verify-all-65-functional-requirements-with-trace-links-to-tasks-and-auto.md), [`G-064`](g-064-verify-all-12-nonfunctional-requirements-with-measured-or-tested-evidenc.md), [`G-065`](g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md), [`G-066`](g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md), [`G-067`](g-067-add-automated-architecture-tests-for-every-design-prohibition.md), [`G-068`](g-068-verify-release-change-control-evidence-for-any-normative-change.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-070`](g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§§28–29, 38`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Publish backup/restore/upgrade/verification runbooks, compatibility horizon, security profile, and release notes. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3162: ## 28. Packaging and deployment
> L3163:
> L3164: ### 28.1 Release bundle
> L3165:
> L3166: AgentDb ships as a versioned deployment bundle:
> L3167:
> L3168: - PostgreSQL 17 image with approved pinned extensions;
> L3169: - immutable SQL migrations for roles, `core`, RLS, commands, catalogs, and
> L3170: tenant baseline;
> L3171: - pinned `pg-boss` and its explicit migration;
> L3172: - Node 22 API/coordinator/tooling image;
> L3173: - generated OpenAPI and SDK contract fixtures;
> L3174: - Compose and production deployment examples;
> L3175: - backup, restore, upgrade, and verification commands;
> L3176: - security, compatibility, recovery, and migration tests.
> L3177:
> L3178: It does not ship a prepopulated mutable PostgreSQL data directory.
> L3179:
> L3180: The pinned extension manifest is:
> L3181:
> L3182: - baseline approved/required where used by migrations: `pgcrypto`, `citext`,
> L3183: `pg_trgm`, `btree_gist`, and `pg_stat_statements`;
> L3184: - optional profiles: `pgaudit` for compliance and `vector` for derived/context
> L3185: search;
> L3186: - prohibited by default: untrusted procedural languages, arbitrary foreign data
> L3187: wrappers, `pg_cron` while `pg-boss` owns timers, and extensions requiring
> L3188: routine runtime superuser authority.
> L3189:
> L3190: Any additional extension requires a signed release decision, version pin,
> L3191: privilege review, backup/restore test, and updated manifest. Runtime roles cannot
> L3192: install extensions.
> L3193:
> L3194: ### 28.2 Processes
> L3195:
> L3196: One service image exposes separate entry points:
> L3197:
> L3198: - `agentdb api`;
> L3199: - `agentdb coordinator`;
> L3200: - `agentdb migrate`;
> L3201: - `agentdb verify`;
> L3202: - schema judge and migration executor modes where enabled.
> L3203:
> L3204: API, coordinator, judge, and executor run as separate processes with separate
> L3205: credentials and resource limits.
> L3206:
> L3207: ### 28.3 Migration lifecycle
> L3208:
> L3209: The one-shot migrator:
> L3210:
> L3211: 1. acquires an advisory migration lock;
> L3212: 2. checks versions and immutable checksums;
> L3213: 3. installs approved extensions with deployment authority;
> L3214: 4. applies expand migrations;
> L3215: 5. migrates the pinned queue schema with a separate credential;
> L3216: 6. performs bounded backfills and validation;
> L3217: 7. applies explicitly authorized contract migrations;
> L3218: 8. seeds catalogs idempotently;
> L3219: 9. records component versions;
> L3220: 10. exits before runtime startup.
> L3221:
> L3222: API startup fails when required migrations are missing. It never silently runs
> L3223: privileged DDL. Persistent installations do not depend on
> L3224: `docker-entrypoint-initdb.d` for upgrades.
> L3225:
> L3226: ### 28.4 Deployment modes
> L3227:
> L3228: - **Standalone:** one AgentDb installation, API, coordinator, PostgreSQL, and
> L3229: object store.
> L3230: - **Hosted Cogit:** Cogit facade/auth plus shared or dedicated AgentDb. Cogit
> L3231: authenticates the request, derives tenant/principal context, forwards a
> L3232: signed short-lived assertion and idempotency/correlation metadata, and
> L3233: exposes compatibility routes; AgentDb still performs object/case/policy
> L3234: authorization.
> L3235: - **Local single tenant:** same schema/API and seeded tenant; no bypass of tenant
> L3236: columns, event recording, or commands.
> L3237: - **Regulated dedicated:** same contracts in a tenant-dedicated database.
> L3238:
> L3239: Deployment topology does not change application semantics.
> L3240:
> L3241: SQLite may be used only for disposable client caches, tests, or export artifacts.
> L3242: It is not an AgentDb backend: it cannot satisfy the canonical concurrency, RLS,
> L3243: queue, event-stream, migration, or extension contracts.
> L3244:
> L3245: ## 29. Operations
> L3246:
> L3247: ### 29.1 Health and readiness
> L3248:
> L3249: API readiness requires database connectivity, compatible schema version,
> L3250: required extensions, and command access. Coordinator readiness additionally
> L3251: requires queue and maintenance locks. Dependency status reports queue, object
> L3252: store, and telemetry without secret details.
> L3253:
> L3254: ### 29.2 Backup and disaster recovery
> L3255:
> L3256: Baseline:
> L3257:
> L3258: - PostgreSQL physical backup and point-in-time recovery;
> L3259: - object-store versioning/retention aligned with artifact metadata;
> L3260: - encryption-key recovery procedure;
> L3261: - periodic isolated restore test;
> L3262: - post-restore queue/domain and artifact/hash reconciliation;
> L3263: - documented RPO/RTO profiles.
> L3264:
> L3265: A backup is not accepted until restore and reconciliation succeed.
> L3266:
> L3267: A restored installation starts in recovery/read-only mode with worker dispatch,
> L3268: queue redrive, outbox publication, and external actions frozen. Before enabling
> L3269: work it reconciles:
> L3270:
> L3271: - every action that may have been in flight at or after the recovery point,
> L3272: using stable provider operation/idempotency identities;
> L3273: - queue jobs and semantic dispatches;
> L3274: - inbox/outbox watermarks;
> L3275: - object-store versions and hashes;
> L3276: - event-stream heads and integrity anchors.
> L3277:
> L3278: Unresolved provider effects become `unknown`. No non-idempotent action or job is
> L3279: blindly redriven. Runtime dispatch resumes only after an authorized recovery
> L3280: decision records reconciliation completion and remaining exceptions.
> L3281:
> L3282: ### 29.3 Retention
> L3283:
> L3284: Retention policies cover events, artifacts, traces, raw ingestion, context,
> L3285: communications, idempotency, queue transport, and derived data independently.
> L3286: Legal hold and audit requirements are explicit. Vendor queue retention never
> L3287: defines business evidence retention.
> L3288:
> L3289: Partition high-volume event and audit tables only after measured volume, using
> L3290: time/tenant-aware designs that preserve per-case and per-execution retrieval.
> L3291:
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
> L3798: ## 38. Change control
> L3799:
> L3800: Any normative change to this specification must include:
> L3801:
> L3802: - the changed decision and rationale;
> L3803: - affected schema, API, security, migration, and acceptance criteria;
> L3804: - compatibility impact;
> L3805: - migration and recovery plan;
> L3806: - updated change-log entry.
> L3807:
> L3808: An implementation detail that does not change these contracts may be documented
> L3809: outside this file.
> L3810:

## Scope

### In scope

- Publish backup/restore/upgrade/verification runbooks, compatibility horizon, security profile, and release notes.
- The focused validation needed to prove: A new operator can deploy, verify, upgrade, restore, reconcile, and diagnose without undocumented knowledge; optional direct-SQL material is included only when selected.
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

1. Read `§§28–29, 38` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the operator-visible input, output, failure, rollback/recovery, and redaction behavior for: Publish backup/restore/upgrade/verification runbooks, compatibility horizon, security profile, and release notes.
4. Implement the artifact as version-controlled configuration, automation, runbook, alert, or release metadata.
5. Use dedicated least-privilege credentials and bounded operations with audit evidence.
6. Exercise the procedure in an isolated production-like environment, including one injected failure.
7. Record measurable completion criteria and the exact command/drill result.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] A new operator can deploy, verify, upgrade, restore, reconcile, and diagnose without undocumented knowledge; optional direct-SQL material is included only when selected.
- [ ] Runbooks use canonical `core` naming and block release when semantic specification, migrations, schema snapshots, OpenAPI, SDKs, fixtures, or tests disagree.
- [ ] The measured operational envelope and dedicated/sharded fallback thresholds from `G-066` are included without weakening their limits.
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
