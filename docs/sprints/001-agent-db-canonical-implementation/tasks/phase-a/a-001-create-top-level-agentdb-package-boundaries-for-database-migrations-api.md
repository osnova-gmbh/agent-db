---
id: A-001
phase: A
stage: 0
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies: []
unlocks:
  - A-002
  - A-003
  - A-004
  - A-091
  - B-CMD-042
  - B-DB-023
  - B-DB-024
  - B-DB-025
  - B-DB-026
  - B-DB-027
  - B-DB-028
  - B-DB-029
  - B-DB-030
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-001: Create the publishable AgentDb package boundaries and dependency graph

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** —
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-002`](a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md), [`A-003`](a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md), [`A-004`](a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md), [`A-005`](a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md)  
**Canonical source:** `§§5, 21.1, 22.2, 28`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create the publishable AgentDb package boundaries, public export maps, internal directories, application ports, infrastructure adapters, process entry points, composition roots, module kit, and test-support boundary. The ticket is complete only when each boundary builds independently and the allowed dependency graph is enforceable.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L180: ## 5. System architecture
> L181:
> L182: `mermaid
L183: flowchart TB
L184:     User[Users and external systems]
L185:     SaaS[Cogit SaaS facade]
L186:     Runtime[Cogit Runtime or another worker]
L187:     SDK[Cogit Agent SDK / generated clients]
L188:     API[AgentDb API]
L189:     Coord[AgentDb coordinator]
L190:     Core[(core)]
L191:     Domain[(tenant_<opaque>)]
L192:     Queue[(pgboss)]
L193:     Store[(object storage)]
L194:     Telemetry[OpenTelemetry / Phoenix]
L195: 
L196:     User --> SaaS
L197:     User --> API
L198:     SaaS --> API
L199:     Runtime --> SDK
L200:     SDK --> API
L201:     API --> Core
L202:     API --> Domain
L203:     API --> Queue
L204:     Coord --> Core
L205:     Coord --> Queue
L206:     API --> Store
L207:     Coord --> Store
L208:     Runtime --> Telemetry
L209: `
> L210:
> L211: ### 5.1 PostgreSQL owns
> L212:
> L213: - canonical IDs and relationships;
> L214: - tenant, organization, workspace, principal, agent, object, case, task, work,
> L215: execution, event, action, context, and evidence records;
> L216: - current projections and immutable versions;
> L217: - uniqueness, referential integrity, state-transition checks, and optimistic
> L218: concurrency;
> L219: - RLS and database-role boundaries;
> L220: - inbox, outbox, idempotency, timers, waits, leases, and fencing state;
> L221: - semantic catalog and schema-governance records;
> L222: - metadata and hashes for external artifacts.
> L223:
> L224: ### 5.2 PostgreSQL does not own
> L225:
> L226: - model invocation or prompt rendering;
> L227: - tool implementation;
> L228: - arbitrary workflow interpretation;
> L229: - remote process termination;
> L230: - provider-specific reconciliation logic;
> L231: - raw binary storage;
> L232: - product login or billing;
> L233: - model chain-of-thought.
> L234:
> L235: ### 5.3 API owns
> L236:
> L237: - authentication and principal resolution;
> L238: - request validation and versioned HTTP contracts;
> L239: - external-to-canonical identity mapping;
> L240: - transaction-local tenant, principal, correlation, and attempt context;
> L241: - business authorization beyond tenant RLS;
> L242: - command/query invocation;
> L243: - queue brokering through a separate queue-only connection;
> L244: - bounded artifact upload and download;
> L245: - normalized errors and idempotency headers;
> L246: - generated OpenAPI.
> L247:
> L248: The API must contain no agent loop, tenant-specific hidden workflow, long-running
> L249: in-process job, duplicated retry scheduler, or post-response hidden write.
> L250:
> L251: ### 5.4 Coordinator owns
> L252:
> L253: - `pg-boss` startup, schedules, retries, dead letters, and redrive;
> L254: - due timer and continuation dispatch;
> L255: - outbox publication and inbox/dispatch reconciliation;
> L256: - stale-attempt detection;
> L257: - queue/domain consistency checks;
> L258: - retention, archival, and projection rebuild jobs;
> L259: - bounded cross-tenant maintenance.
> L260:
> L261: The coordinator does not execute agent work.
> L262:
> L263: ### 5.5 Runtime and SDK own
> L264:
> L265: The SDK is the language-facing contract. Cogit Runtime is the primary Python
> L266: worker adapter. A worker:
> L267:
> L268: - claims work through the API;
> L269: - executes the agent loop;
> L270: - renders model-specific input from an authorized context manifest;
> L271: - records the exact compiled-input artifact and hash;
> L272: - heartbeats with an attempt token;
> L273: - records execution evidence;
> L274: - settles or parks work through the API;
> L275: - keeps only private local recovery/cache/outbox state.
> L276:
> L277: The runtime-local database is never shared coordination authority when AgentDb is
> L278: configured.
> L279:
> L2426: ## 21. Transactions, concurrency, and command invariants
> L2427:
> L2428: ### 21.1 Request context
> L2429:
> L2430: Every API command starts a transaction and invokes a trusted
> L2431: `begin_request(...)` function with:
> L2432:
> L2433: - tenant;
> L2434: - principal;
> L2435: - request and correlation IDs;
> L2436: - optional current attempt ID and token.
> L2437:
> L2438: The function validates active identity and membership, verifies the attempt, and
> L2439: sets transaction-local context. Missing or invalid context fails closed.
> L2440:
> L2568: ### 22.2 Database roles
> L2569:
> L2570: | Role | Login | Purpose |
> L2571: | --- | --- | --- |
> L2572: | `agentdb_owner` | No | Owns `core` |
> L2573: | `agentdb_migrator` | Deployment only | Signed platform/module migrations |
> L2574: | `agentdb_extension_owner` | No | Approved extensions |
> L2575: | `agentdb_queue_owner` | No | Owns only `pgboss` |
> L2576: | `agentdb_queue_migrator` | Deployment only | Pinned queue migrations |
> L2577: | `agentdb_api` | Yes | Execute public command/query functions |
> L2578: | `agentdb_coordinator` | Yes | Bounded maintenance/reconciliation |
> L2579: | `agentdb_queue_api` | Yes | Minimal fetch/touch/complete/fail |
> L2580: | `agentdb_queue_coordinator` | Yes | Send/schedule/queue maintenance |
> L2581: | `agentdb_schema_judge` | Service only | Read isolated schema revisions and write findings |
> L2582: | `agentdb_migration_executor` | Service only | Apply one approved immutable revision |
> L2583: | `agentdb_analytics_builder` | Service only | Rebuild derived structures |
> L2584: | `agentdb_health` | Yes | Health/version checks |
> L2585: | `agentdb_backup` | Operations only | Backup and restore |
> L2586:
> L2587: No runtime role owns an application table or holds `SUPERUSER`, `BYPASSRLS`,
> L2588: `pg_read_all_data`, or membership in an owner role.
> L2589:
> L2590: API and coordinator each use separate core and queue pools. A queue-library
> L2591: credential cannot read `core`; a core credential cannot access `pgboss`.
> L2592:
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

## Scope

### In scope

- Create each logical boundary defined by the architecture contract as a separate workspace package: contracts, application, database, API, coordinator, queue adapter, artifact adapter, SDK, runtime adapters, module kit, observability, deployment, and test support.
- Add explicit package export maps and internal directories.
- Define process-specific application port locations, including the API request-unit-of-work contract and separate API artifact-transfer/coordinator retention capabilities, without implementing infrastructure behavior.
- Export reusable API/coordinator factories and create deployment-owned composition-root locations for API, coordinator, migrator, verifier, judge, and executor modes.
- The focused validation needed to prove: each boundary builds independently, the dependency graph is acyclic, and no package imports another boundary's internal implementation.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One independently buildable workspace package for each logical boundary.
- Explicit export maps and inaccessible `internal` implementation paths.
- Application port modules containing process-specific interfaces only, with no concrete adapter imports.
- An `ApiRequestUnitOfWorkPort` contract that keeps `begin_request(...)`, authorization, and command/query execution on one transaction/connection.
- API/coordinator factory exports plus deployment-owned empty executable composition entry points that compile without embedding business behavior.
- One architecture fixture proving the intended package graph can be inspected by `A-004` and `A-005`.

## Implementation steps

1. Read `§§5, 21.1, 22.2, 28` and the architecture contract. List each logical boundary, its responsibility, public exports, forbidden dependencies, request-transaction contract, and process credentials.
2. Choose concrete workspace/package names without merging responsibilities or inventing new semantic layers.
3. Create the package directories, package metadata, explicit export maps, and `internal` directories.
4. Create contract/application-port entry points containing only types/interfaces required to establish dependency direction. Split API commands/queries, coordinator maintenance commands, API queue operations, coordinator queue operations, API artifact transfer, and coordinator artifact retention/deletion into non-overlapping capabilities.
5. Define the request-unit-of-work interface so trusted context, `begin_request(...)`, authorization, and command/query execution are bound to one connection and transaction.
6. Create empty infrastructure adapter entry points and reusable API/coordinator factories that compile against public ports only.
7. Create deployment-owned executable composition-root locations; do not wire credentials or behavior owned by later tickets.
8. Create test-support as test-only and prove no production package depends on it.
9. Add a machine-readable package dependency declaration that `A-004`/`A-005` can validate, including the allowed `api` to `contracts` edge and forbidden reverse edge.
10. Build every boundary independently and inspect the graph for cycles, deep imports, SDK-to-server imports, API/coordinator coupling, application-to-adapter dependencies, or process-capability overlap.
11. Record the final package map, public entry points, process-specific ports, and composition roots in the handoff.

## Required test cases

- [ ] Every package builds independently from declared public dependencies.
- [ ] A deliberately introduced dependency cycle is detectable by the architecture fixture.
- [ ] A deep import into another package's `internal` path is impossible or detectable.
- [ ] `contracts` and `application` compile without infrastructure/runtime dependencies.
- [ ] API compiles against application and contracts; contracts cannot import API.
- [ ] API and coordinator packages compile without importing each other's internals.
- [ ] Production packages compile without `test-support`.
- [ ] API and coordinator command, queue, and artifact capabilities are distinct and non-castable.
- [ ] Request-scoped command/query capabilities cannot escape their unit-of-work transaction.

## Acceptance criteria

- [ ] The package map implements every logical boundary in the architecture contract.
- [ ] The dependency graph is acyclic and follows the allowed direction.
- [ ] Public exports are explicit and internal files are not deep-importable.
- [ ] Each boundary builds independently and no package imports another boundary's private implementation.
- [ ] No database row, `pg-boss` type, provider type, credential, or server implementation leaks into public contracts.
- [ ] Only deployment owns executable process entry points and concrete credential/adapter wiring; signed module migrations and governed-schema execution use distinct authorities.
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
