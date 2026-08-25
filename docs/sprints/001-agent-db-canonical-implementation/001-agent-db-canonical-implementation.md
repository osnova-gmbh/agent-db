# Sprint 001: AgentDb canonical implementation

**Status:** Ready for execution planning  
**Normative source:** [`docs/normative/012-agent-db.md`](../../normative/012-agent-db.md), version `1.0-draft`, consolidated 2026-08-23. Section and line numbers in ticket excerpts refer to the consolidated specification and may need reverification.  
**Goal:** Deliver the complete AgentDb canonical specification through small, dependency-ordered tasks without changing its identities, invariants, lifecycles, boundaries, or seven-phase roadmap.  
**Duration:** Multi-release master sprint. This scope is intentionally not presented as one two-week commitment. Each phase must be capacity-planned into one or more time-boxed execution sprints with 20% contingency.  
**Owner:** Unassigned  
**Executable tickets:** [908 detailed per-task files, grouped by phases A–G](tasks/README.md)  
**Architecture contract:** [AgentDb package boundaries, contracts, and dependency rules](architecture-boundaries.md)  

## How to use this backlog

This document is the roadmap/index. Each row links conceptually to one expanded executable ticket in the ticket registry above; the task files contain the bounded canonical excerpt, dependencies and unlocks, exact scope, expected artifacts, implementation steps, required tests, acceptance criteria, parallelization rules, non-goals, and handoff requirements. The registry also splits every canonical schema object, database command, required HTTP resource, functional requirement, nonfunctional requirement, canonical acceptance bullet, resolved decision, and design prohibition into its own leaf file.

This backlog does not create a competing specification. If a task and the canonical specification disagree, the canonical specification wins and this backlog must be corrected.

Each task is deliberately narrow. A coding agent executing one task must:

1. read the cited canonical section, the package architecture contract, and every dependency listed for the task;
2. implement only the named schema, command, adapter, contract, test, or operational artifact;
3. preserve all existing tenant keys, composite foreign keys, immutable-history rules, fencing rules, authorization checks, and atomic event/outbox behavior;
4. add or update focused automated tests for the behavior changed by the task;
5. run the smallest relevant test set plus lint and type-check for the touched package;
6. regenerate committed contracts or fixtures when the task changes them;
7. leave no stub, placeholder, skipped test, unbounded query, hidden write, or undocumented privilege;
8. record any required normative change in the canonical specification and its change log before implementation.

Every task must remain inside one owning package boundary when possible. A boundary-spanning change uses boundary-local leaf tickets plus an integration/coordination ticket; it must not create cross-package internal imports, duplicate lifecycle rules, vendor-type leakage, or a second public contract.

Tasks are ordered by dependency within each phase. Tasks with the same dependency may run in parallel. A phase gate may start only after every non-optional task in that phase is complete. Optional capabilities remain listed so that the full specification is represented, but they do not block Phase G unless selected for the release profile.

## Global definition of done

- [ ] Every task's acceptance check passes in CI.
- [ ] All SQL migrations are forward-only, immutable, checksummed, and reproducible from an empty database.
- [ ] Generated OpenAPI, SDK JSON Schema, HTTP fixtures, and implementation behavior agree.
- [ ] The publishable package dependency graph is acyclic; imports and public exports satisfy the architecture contract.
- [ ] Every shared tenant table carries `tenant_id`, forced RLS, `USING`, `WITH CHECK`, indexed access paths, and tenant-preserving foreign keys.
- [ ] Runtime roles have no table ownership, unrestricted DML, `SUPERUSER`, `BYPASSRLS`, `pg_read_all_data`, protected DDL, or vendor-table access.
- [ ] Every worker-originated mutation validates the current attempt token and fencing generation.
- [ ] Every accepted state change atomically writes its immutable evidence, version/attempt, projection, event/stream position, policy result, and required outbox/timer rows.
- [ ] Historical replay, projection rebuild, and resume cannot repeat external effects.
- [ ] Secrets and large bodies never appear in ordinary database strings, errors, logs, traces, or queue payloads.
- [ ] All phase gates and the final specification-coverage audit pass.

## Seven-phase delivery map

| Phase | Canonical name | Exit gate |
| --- | --- | --- |
| A | Executable foundation | Two-tenant isolation, immutable events, identity mapping, migration checksum, and restart tests pass. |
| B | Cases and shared work | Concurrent/crash suite and a complete case/work/execution path pass. |
| C | Long-running coordination | No active resource during waits, stale-worker fencing on every command, and a reproducible timeline pass. |
| D | Safe effects, context, and evidence | Ambiguous-provider, compensation, context reproduction, and complete-case evaluation scenarios pass. |
| E | Domain platform | Typed object module, catalog consistency, raw-data reconciliation, and derived-data isolation pass. |
| F | Governed evolution | An agent-proposed safe change reaches production only after deterministic validation and approval; unsafe changes fail. |
| G | Hosted migration and hardening | Canary tenant, reconciliation window, security review, restore drill, and operational SLOs pass. |

## Phase A — executable foundation

### A.1 Repository, toolchain, images, and migration foundation

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-001 | Create the separate publishable AgentDb package boundaries, public export maps, process-specific application ports, adapters, deployment-owned composition roots, and test-support boundary defined by the architecture contract. | — | Each boundary builds independently; the graph is acyclic; request context/command execution share one transaction; API/coordinator/artifact capabilities and migrator/executor authorities remain distinct; no internal imports cross boundaries. | §§5, 21, 22, 28 |
| A-002 | Pin Node.js 22 and PostgreSQL 17 in development and CI configuration. | A-001 | Local and CI version checks fail on incompatible major versions. | §28.1 |
| A-003 | Select and lock the Node package manager and dependency lockfile for AgentDb packages. | A-001 | A clean, offline-capable locked install succeeds and lockfile drift fails CI. | §§28.1, 32 NFR-010 |
| A-004 | Add formatting, linting, type-checking, public-export validation, and dependency/source-boundary checks for every AgentDb package. | A-001 | CI rejects forbidden/deep imports, protected-table DML outside database commands/migrations, process/artifact/migration authority overlap, and vendor queue types in public contracts. | §32 NFR-010 |
| A-005 | Add unit, database-integration, contract, architecture, and end-to-end CI jobs. | A-004 | A deliberately failing test in each suite fails its job; the architecture job executes every boundary assertion before database/end-to-end jobs. | §33 |
| A-006 | Build the PostgreSQL 17 image without a prepopulated mutable data directory. | A-002 | A fresh container starts empty and accepts migrations; image inspection finds no bundled cluster data. | §28.1 |
| A-007 | Encode the required, optional, and prohibited PostgreSQL extension manifest. | A-006 | Verification accepts pinned approved extensions and rejects an unmanifested or prohibited extension. | §28.1 |
| A-008 | Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points. | A-002, A-003 | Every entry point starts, prints its version, and exits or remains healthy as appropriate. | §28.2 |
| A-009 | Add separate schema-judge and migration-executor entry points behind disabled-by-default configuration. | A-008 | Both modes refuse to start without their dedicated credentials and enablement flag. | §28.2 |
| A-010 | Create standalone Compose services for PostgreSQL, API, coordinator, object store, and one-shot migrator. | A-006, A-008 | `compose up` runs migration first and reaches healthy API/coordinator/object-store services. | §§28.1, 28.4 |
| A-011 | Add strict configuration loading and startup secret validation for every process. | A-008 | Missing or cross-used core, queue, judge, executor, and backup credentials fail with redacted errors. | §§22.2, 22.8 |
| A-012 | Create `schema_versions` with component, version, migration checksum, applied time, and release identity. | A-006 | Reapplying the same checksum is idempotent; changing an applied checksum fails. | §§20.3, 28.3 |
| A-013 | Implement the one-shot migrator's advisory lock and version/checksum preflight. | A-012 | Two migrators serialize; incompatible or altered history prevents runtime startup. | §§21.2, 28.3 |
| A-014 | Implement extension installation with deployment-only authority and manifest verification. | A-007, A-013 | Runtime credentials cannot install extensions; migrator installs only manifest entries. | §§28.1, 28.3 |
| A-015 | Create the `agent_core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries. | A-013 | Ownership and grants match the canonical physical layout; `public` has no accidental application objects. | §6 |
| A-016 | Create all canonical database roles as login or no-login roles exactly as specified. | A-015 | Role inspection matches the role matrix and no runtime role inherits an owner role. | §22.2 |
| A-017 | Split API and coordinator core/queue credentials and connection pools. | A-016 | Core credentials cannot access `pgboss`; queue credentials cannot read `agent_core`. | §22.2 |
| A-018 | Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks. | A-015 | Migration tests reject naive timestamps, unbounded extension payloads, and invalid statuses. | §§20.1, 32 |
| A-019 | Implement forward-only migration ordering for core, queue, catalog seed, validation, and contract steps. | A-013 | Empty-database and previous-release upgrade tests produce the same recorded component versions. | §28.3 |
| A-020 | Make API startup verify required schema and extension versions without running DDL. | A-012, A-014 | Missing migration or extension makes readiness fail and performs no privileged write. | §§28.3, 29.1 |

### A.2 Request context and reusable security primitives

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-021 | Implement trusted authentication-to-tenant/principal resolution at the API boundary. | A-008, A-011 | Caller-supplied tenant fields cannot alter authenticated scope. | §§5.3, 22.1, FR-043 |
| A-022 | Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context. | A-016, A-021 | Missing, inactive, or mismatched identity fails closed before a command runs. | §21.1 |
| A-023 | Create leak-safe request-context helper functions for RLS policies. | A-022 | Helpers return only transaction-local validated identity and cannot be persisted across pooled requests. | §§21.1, 22.3 |
| A-024 | Create a forced-RLS policy template with both `USING` and `WITH CHECK`. | A-023 | A sample tenant table denies cross-tenant select, insert, update, delete, and existence inference. | §22.3 |
| A-025 | Add a migration assertion that every shared tenant table has direct `tenant_id`, forced RLS, and indexed policy columns. | A-024 | CI fails when a fixture migration omits any required property. | §§6.1, 22.3, FR-042 |
| A-026 | Implement the security-definer function baseline generator/checker. | A-016 | Functions pin `search_path`, qualify objects, revoke `PUBLIC`, validate identifiers, and enforce input bounds. | §22.7 |
| A-027 | Implement reusable immutable-row mutation guards owned by a non-runtime role. | A-016 | Runtime `UPDATE` and general `DELETE` fail for a protected fixture while authorized retention remains separate. | §10.4 |
| A-028 | Implement reusable audit timestamp handling without hidden business writes. | A-018 | Mutable fixtures receive deterministic timestamps and command output reports all business changes. | §21.5 |
| A-029 | Add a tenant-negative database test harness that runs every query and command as two tenants. | A-024 | The harness detects read, write, link, error-message, count, and timing-based fixture leaks. | §§22, 33.2 |
| A-030 | Add a role-grant audit test that rejects owner, superuser, `BYPASSRLS`, all-data, and protected-DDL privileges. | A-016 | The canonical runtime role matrix passes and an overprivileged fixture role fails. | §§22.2, 33.2 |

### A.3 Tenants, organizations, workspaces, principals, agents, and tools

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-031 | Create the `tenants` table, statuses, isolation profiles, lifecycle version, source revision, tombstone, settings, and retention-profile reference. | A-018, A-024 | Constraints reject invalid profiles/statuses and duplicate external references/slugs. | §7.1 |
| A-032 | Implement opaque immutable tenant schema-name generation. | A-031 | Generated names contain no tenant/organization input, are unique, and cannot be renamed by runtime roles. | §§6.2, 7.1 |
| A-033 | Implement idempotent `provision_tenant` through schema, baseline modules, catalog, grants, seed checks, and default workspace creation. | A-031, A-032, A-043, A-105 | Repetition returns the same tenant; partial failure resumes safely and tenant remains `provisioning`. | §§7.1, 23.1 |
| A-034 | Implement `activate_tenant` with compare-and-set lifecycle and provisioning prerequisites. | A-033 | Activation fails until every prerequisite passes and succeeds once for the expected version/revision. | §7.1 |
| A-035 | Implement `suspend_tenant` and stop-new-claim/dispatch ordering. | A-034 | Suspension prevents new work before status advances and stale revisions cannot reverse it. | §§7.1, 23.1 |
| A-036 | Implement `begin_tenant_deletion` with tombstone, legal-hold, and retention preconditions. | A-034 | Deletion records a tombstone before physical processing and blocks new work. | §§7.1, 23.1 |
| A-037 | Implement bounded `complete_tenant_deletion`. | A-036 | Completion runs only after eligible retention processing and emits an audit event. | §§7.1, 23.1 |
| A-038 | Implement `restore_tenant` with higher source revision, retained-data proof, and complete reprovision checks. | A-036 | Delayed/equal revisions cannot resurrect; unrestorable data requires a new tenant identity. | §7.1 |
| A-039 | Create `organizations` with same-tenant parent hierarchy, effective dates, and status. | A-031 | Cross-tenant parents and invalid dates fail. | §7.2 |
| A-040 | Implement `create_organization` and `transition_organization` with atomic object registration. | A-039, A-063 | Commands use expected versions, emit events, and preserve one stable object identity. | §§7.2, 8.3, 23.1 |
| A-041 | Add cycle-safe organization hierarchy mutation under an appropriate lock. | A-039 | Self and concurrent multi-node cycles are rejected. | §§7.2, 21.2 |
| A-042 | Create `workspaces` with policy, retention, classification versions, and status. | A-031, A-095, A-097 | Workspace key uniqueness, exact profile-version references, and same-tenant organization scope are enforced. | §7.3 |
| A-043 | Implement `create_workspace` and `transition_workspace` with atomic object registration. | A-042, A-063 | Only canonical transitions succeed; every accepted transition emits an event and preserves one stable object identity. | §§7.3, 8.3, 23.1 |
| A-044 | Implement atomic `replace_default_workspace`. | A-042 | The replacement must be active and same-tenant; no committed state has an invalid default. | §§7.1, 7.3, 23.1 |
| A-045 | Enforce default-workspace, live-reference, module-compatibility, and legal-hold transition guards. | A-043, A-044 | Suspension/retirement/deletion tests fail unless all canonical conditions are met. | §7.3 |
| A-046 | Create `principals` with kinds, lifecycle source revision, status, tombstone, and bounded attributes. | A-031 | Principal kind is constrained and stale lifecycle revisions fail. | §7.4 |
| A-047 | Create `tenant_memberships`, `organization_memberships`, and `workspace_memberships` with role, validity, grantor, policy version, and revocation. | A-039, A-042, A-046 | Invalid validity intervals and cross-tenant references fail; overlapping valid memberships remain representable unless a separate policy forbids them. | §7.4 |
| A-048 | Create `teams` and `team_memberships` with tenant-preserving constraints. | A-046 | Team membership cannot cross tenants and has attributable validity history. | §7.4 |
| A-049 | Implement `register_principal` and `transition_principal`. | A-046, A-022 | Commands are idempotent by external identity and reject stale revisions/resurrection. | §23.1 |
| A-050 | Create `agents` with one immutable same-tenant agent principal binding. | A-046 | Non-agent principals, duplicate bindings, and tenant mismatch fail. | §7.5 |
| A-051 | Create immutable `agent_versions` with semantic version, digests, contract, manifest, capability requirements, and lifecycle. | A-050 | Published fields cannot mutate and retirement preserves historical references. | §7.5 |
| A-052 | Implement `register_agent`, `publish_agent_version`, and `retire_agent_version`. | A-050, A-051 | Exact version attribution survives replacement and retired versions cannot start new executions. | §23.1 |
| A-053 | Create stable `capabilities` and scoped `capability_grants`. | A-046 | Scope, validity, quota, delegation, policy, and revocation are represented and tenant-preserving. | §§7.5, 20.3 |
| A-054 | Implement `grant_capability` and `revoke_capability`. | A-053 | A manifest requirement never grants authority and revocation takes effect at command time. | §23.1 |
| A-055 | Create `tools` and immutable `tool_versions` with operation schemas, risk, effect, idempotency, reconciliation, and secret-handle requirements. | A-053 | Published versions are immutable and plaintext secret fields are absent. | §§17.4, 20.3 |
| A-056 | Create `agent_tool_grants` with exact tool version, scope, validity, quota, policy, and revocation. | A-050, A-055 | A tool call with a missing, wrong-version, expired, or revoked grant fails. | §17.4 |
| A-057 | Create `resource_refs` with the canonical external identity unique key and object-only target constraint. | A-031 | Duplicate source identity and arbitrary polymorphic non-object targets fail. | §7.6 |

### A.4 Selective object registry and relationships

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-058 | Create versioned `object_types` with class, module, storage, natural-key, policy, schema, status, and checksum fields. | A-031 | Tenant/global uniqueness rules and allowed object classes are enforced. | §8.2 |
| A-059 | Seed the canonical always-object-backed platform object types. | A-058 | Every required business, control, runtime, and evidence type is cataloged without registering ordinary join rows. | §8.1 |
| A-060 | Create `objects` as identity/governance metadata with composite tenant/type/class keys and no arbitrary state JSON. | A-042, A-058 | Schema inspection finds no generic `data` column and enforces all composite keys. | §8.3 |
| A-061 | Implement protected `register_object` with atomic typed-row creation. | A-060 | A committed object always has one compatible typed owner row; rollback leaves neither. | §§8.3, 23.1 |
| A-062 | Add subtype guard triggers for tenant, type, class, storage target, and incompatible duplicate subtype claims. | A-061 | Wrong type/class/storage and second subtype fixtures fail. | §8.3 |
| A-063 | Enforce authoritative workspace/organization scope on `objects`. | A-039, A-042, A-060 | Mismatched workspace organization fails unless an explicit policy permits it; subtype duplicates are read-only. | §8.3 |
| A-064 | Create `object_relationship_types` with direction, inverse label, allowed types, cardinality, temporal behavior, and authority semantics. | A-058 | Invalid source/target definitions and undeclared authority semantics fail validation. | §8.4 |
| A-065 | Create append-oriented temporal `object_relationships`. | A-060, A-064 | Same-tenant, type, temporal, direction, and cardinality constraints are enforced. | §8.4 |
| A-066 | Implement `relate_objects` and `end_object_relationship`. | A-065 | Commands serialize required cardinality, preserve history, and emit attributed events. | §23.1 |
| A-067 | Create time-bounded `object_access_grants`. | A-060, A-053 | Grants carry operation, policy, issuer, validity, and revocation; expiry fails immediately. | §§8.4, 20.4 |
| A-068 | Implement effective object-access queries without arbitrary graph-reachability grants. | A-064, A-067, A-047 | Only declared relationship-derived authority contributes and hidden objects do not leak. | §§8.4, 23.1 |

### A.5 Immutable event, audit, inbox, outbox, and idempotency foundation

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-069 | Create `event_types` with namespace, schema version, payload schema, owner, categories, retention, and lifecycle. | A-058 | Invalid payload/category combinations fail typed event emission. | §10.1 |
| A-070 | Create immutable `events` with attribution, correlation, causation, payload commitment, classification, retention, and hash metadata. | A-027, A-069 | Runtime roles cannot mutate/delete and source clocks do not define stream order. | §§10.1, 10.4 |
| A-071 | Implement versioned RFC 8785/SHA-256 canonical event encoding with AgentDb domain separation. | A-070 | Published hash fixtures are stable across process restart and supported implementations. | §10.4 |
| A-072 | Create immutable `event_objects`, mutable `event_attribution_heads`, and `effective_event_objects`. | A-060, A-070 | Initial attribution is atomic, one root chain exists per tuple, and effective view shows only current adds. | §10.2 |
| A-073 | Implement target-event locking and `correct_event_attribution`. | A-072 | Corrections append add/retract assertions, supersede one head, and never edit the original event/link. | §10.2 |
| A-074 | Create append-only `event_relationships` with provenance, confidence, observed/inferred status, and canonical hash. | A-070 | Inferred relationships cannot overwrite producer causation and cannot mutate. | §10.2 |
| A-075 | Create `tenant_audit_stream` with ordered positions and hash-chain fields. | A-070, A-071 | Concurrent append allocates unique authoritative positions and verifies the chain. | §§10.3, 20.5 |
| A-076 | Create immutable `audit_events` as an event extension with actor, role, operation, target, outcome, policy, and commitments. | A-070, A-075 | Security/admin actions are attributable and redact prohibited values. | §10.4 |
| A-077 | Create `inbox_messages` with source identity, payload commitment, processing status, result, and deduplication. | A-024 | Duplicate source delivery produces one accepted semantic result. | §§10.6, 20.9 |
| A-078 | Create `outbox_messages` with stable message ID, destination, payload artifact/reference, claim fields, and publication state. | A-024 | A business transaction can commit an unpublished durable message without network I/O. | §§20.9, 21.3 |
| A-079 | Create `idempotency_records` keyed by tenant, principal, operation, and key. | A-024 | Same request returns the recorded result; different request hash returns `idempotency_conflict`. | §21.4 |
| A-080 | Implement the generic fenced `maintenance_claims` protocol with one-time token, generation, lease, retry, and status. | A-027 | A stale coordinator cannot extend, acknowledge, fail, delete, or overwrite a replacement claim. | §§20.9, 21.6 |
| A-081 | Implement bounded outbox claim, publish, acknowledge, fail, and retry operations. | A-078, A-080 | Publication is acknowledged only after destination confirmation of the stable identity. | §21.6 |

### A.6 API and contract baseline

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| A-082 | Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit. | A-021, A-022 | No command performs a post-response hidden write or leaves transaction context in the pool. | §§5.3, 21.1 |
| A-083 | Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details. | A-082 | Every required error class has a fixture and authorization errors do not leak existence. | §24.3 |
| A-084 | Define SDK-owned JSON Schema generation and generated committed OpenAPI as one pipeline. | A-003 | Drift between source models, OpenAPI, and generated fixtures fails CI. | §24.1 |
| A-085 | Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics. | A-084 | Round-trip fixtures cover names, times, additive fields, and version errors. | §24.1 |
| A-086 | Add `/v1` identity, organization, workspace, object, relationship, and event resource skeletons wired only to canonical commands/queries. | A-040, A-043, A-049, A-052, A-066, A-070, A-082 | Routes authenticate, authorize, validate, and never perform general table DML. | §§23.1, 24.2 |
| A-087 | Generate the first language-neutral client and Python runtime-facing client from the committed contract. | A-084, A-086 | Both clients pass the same wire fixtures and unknown additive response fields. | §§5.5, 24 |
| A-088 | Implement API health/readiness for database, schema, extensions, and command grants. | A-020, A-086 | Readiness reports incompatible dependencies without secrets. | §29.1 |
| A-089 | Implement coordinator health/readiness for core, queue pool, and maintenance claim access. | A-017, A-080 | Coordinator readiness fails independently when queue or claim access is unavailable. | §29.1 |
| A-090 | Add standalone restart smoke tests for database, API, coordinator, and generated client. | A-010, A-088, A-089 | Restart preserves committed identity, event, outbox, and migration history. | §§32 NFR-002, 34 Phase A |
| A-091 | Add the complete Phase A two-tenant isolation suite. | A-029, A-086 | Tenant B cannot discover, read, mutate, infer, or link Tenant A data through SQL, HTTP, errors, or events. | §§33.2, 34 Phase A |
| A-092 | Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows. | A-024, A-069 | Global rows are writable only by signed migration roles; tenant rows remain isolated; operational tables reject nullable tenant keys. | §22.3 |
| A-093 | Add immutable event, attribution-correction, audit, and migration-checksum gate tests. | A-071, A-073, A-076, A-090, A-092 | Every Phase A gate condition passes from an empty deployment and after restart. | §§33.4, 34 Phase A |
| A-094 | Create `classification_profiles` with tenant ownership, stable identity, status, and current-version pointer. | A-018, A-031 | Cross-tenant references, invalid statuses, and duplicate tenant-scoped profile identities fail. | §§20.8, 22.8 |
| A-095 | Create immutable `classification_profile_versions` with handling, residency, purpose, export, redaction, and checksum rules. | A-027, A-094 | Published versions cannot be mutated or deleted and all referenced rules are schema-validated. | §§20.8, 22.8 |
| A-096 | Create `retention_profiles` with tenant ownership, stable identity, status, and current-version pointer. | A-018, A-031 | Cross-tenant references, invalid statuses, and duplicate tenant-scoped profile identities fail. | §§20.8, 22.8 |
| A-097 | Create immutable `retention_profile_versions` with min/max retention, legal hold, erasure, archive, and checksum rules. | A-027, A-096 | Published versions cannot be mutated or deleted and invalid retention windows fail. | §§20.8, 22.8 |
| A-098 | Bind tenant and workspace profile-version references after profile tables exist. | A-031, A-042, A-095, A-097 | Every non-null profile reference is tenant-preserving and points to an immutable exact version. | §§7.1, 7.3, 22.8 |
| A-099 | Create the `modules` registry with stable identity, signing authority, status, and compatibility metadata. | A-018 | Duplicate module identities and invalid lifecycle states fail. | §§18.2, 20.10 |
| A-100 | Create immutable `module_versions` with manifest, signature, checksum, compatibility, and migration metadata. | A-027, A-099 | Published module versions cannot be changed and invalid signatures/checksums fail verification. | §§18.2, 20.10 |
| A-101 | Create `tenant_modules` with exact installed version, status, configuration, and installation evidence. | A-031, A-100 | One tenant cannot reference another tenant's installation and incompatible versions fail. | §§18.2, 20.10 |
| A-102 | Create tenant-bound `schema_catalog` roots with exact module and schema-version references. | A-018, A-031 | Catalog roots are tenant-preserving and cannot claim an uninstalled module version. | §§18.1, 20.10 |
| A-103 | Create `column_catalog` entries and schema-catalog table/view/function entries with physical identity, semantics, mutability, classification, retention, and checksum metadata. | A-095, A-097, A-102 | Catalog entries resolve to real governed objects and reject missing required semantics without inventing a separate table catalog. | §§18.1, 20.10 |
| A-104 | Create the read-only `relationship_catalog` view over authoritative governed foreign keys and semantic relationships. | A-103 | Catalog relationships resolve both endpoints, match physical tenant-preserving constraints, and expose no duplicate writable store. | §§18.1, 20.10 |
| A-105 | Seed and verify the minimal signed baseline module and catalog required by tenant provisioning. | A-016, A-101, A-104 | Repeated seed is idempotent; signature, catalog, grants, and installation checks all pass before provisioning can activate. | §§7.1, 18.2, 23.1 |
| A-106 | Run and record the Phase A gate. | A-091, A-093, A-098, A-105 | Two-tenant isolation, immutable events, identity mapping, migration checksum, and restart tests pass. | §34 Phase A |

## Phase B — cases and shared work

### B.1 Cases, participants, state, and completion

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| B-001 | Create versioned `case_types` with object type, state schema, state machine, completion policy, defaults, and module binding. | A-058 | Published definitions are immutable and case state validates against the exact schema version. | §9.1 |
| B-002 | Create `cases` as an object-backed current projection with source uniqueness, stream head, outcome, errors, and version. | A-060, B-001 | Case ID/type/class must match its object and case type; scope is not duplicated. | §§8.5, 9.2 |
| B-003 | Add protected case subtype constraints and one-transaction object/case registration. | A-062, B-002 | Wrong object type/class and half-created case/object states fail. | §8.5 |
| B-004 | Create immutable `case_state_versions` with schema version, cause event/sequence, creator, and hash. | B-002, A-027 | `(tenant, case, version)` is unique and published state cannot mutate. | §9.5 |
| B-005 | Create `case_event_stream` and per-case sequence/hash-head append primitive. | B-002, A-071 | Concurrent writers get unique authoritative positions and retries cannot position one event twice. | §10.3 |
| B-006 | Implement atomic `create_case` including object, projection, initial state, `case.created`, attribution, stream position, and outbox. | B-003, B-004, B-005, A-081 | Fault injection at each write leaves all-or-nothing state. | §§23.2, 21.3 |
| B-007 | Implement the canonical case status transition matrix with expected-version checks. | B-006 | Every allowed edge succeeds and every unspecified edge returns `invalid_transition`. | §9.3 |
| B-008 | Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers. | B-007 | Cancellation stops new dispatch/work, preserves evidence, and invokes only registered deterministic extension handlers. | §9.3 |
| B-009 | Implement deterministic `evaluate_case_completion` with current task/owner checks and a typed unmet-requirement registry for later phase checks. | B-006 | The result deterministically enumerates current unmet requirements and stable extension IDs without querying nonexistent future-phase tables. | §9.6 |
| B-010 | Implement explicit case completion through the completion policy. | B-007, B-009 | Task/execution success alone never closes a case; failed requirements return `completion_requirements_unmet`. | §9.3 |
| B-011 | Implement authorized `reopen_case`. | B-010 | Reopen records actor, reason, prior outcome, new state version, and event without deleting history. | §9.3 |
| B-012 | Create temporal `case_participants` with canonical roles, constraints, and attribution. | B-002, A-046 | Cross-tenant participants and invalid/overlapping intervals fail. | §9.4 |
| B-013 | Enforce exactly one active owner unless the pinned case-type policy allows plural ownership. | B-012 | Singular overlap fails; plural mode disables the singular owner projection. | §9.4 |
| B-014 | Implement atomic owner transfer under the case lock. | B-013, B-005 | Prior interval ends, new interval begins, projection/event update commits atomically. | §9.4 |
| B-015 | Create versioned `case_role_permissions` and scoped `case_access_grants`. | B-012, A-053 | Core permission meanings cannot be redefined and grants enforce field/artifact scope and validity. | §9.4 |
| B-016 | Implement add/remove participant commands with role, capability, policy, and separation-of-duty checks. | B-014, B-015 | Revocation immediately removes authority while history remains attributable. | §§9.4, 23.2 |
| B-017 | Implement `get_case`, search, state, completion, and timeline queries using effective access. | B-015, B-005 | Queries expose normalized scope/owner sources and redact unauthorized event links/payload. | §§9.2, 22.4, 23.2 |
| B-018 | Add `/v1/cases` participant, transition, state, completion, reopen, and timeline routes. | B-006–B-017, A-082 | Routes invoke only canonical commands and generated contract tests pass. | §24.2 |

### B.2 Tasks, assignments, dependencies, work, and executions

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| B-019 | Create object-backed `tasks` with parent, status, contract, state-machine, priority, due time, and version. | B-002, A-060 | Task identity is separate from work/attempt/execution and cross-case parents fail. | §11.1 |
| B-020 | Create temporal `task_assignments` for principal, agent, team, and capability selectors. | B-019, A-048, A-053 | Assignment type, validity, acceptance, release, and attribution are preserved. | §11.1 |
| B-021 | Enforce singular accountable assignment unless the task-kind contract enables plural accountability. | B-020 | Overlap fails in singular mode and singular projection disappears in plural mode. | §11.1 |
| B-022 | Implement assign, accept, release, and atomic accountable-transfer commands. | B-020, B-021 | Commands lock the case, preserve assignment history, and emit events. | §23.4 |
| B-023 | Create typed `task_dependencies` with deterministic conditions and creation evidence. | B-019 | Self and default cross-case edges fail. | §11.2 |
| B-024 | Implement cycle detection under a case advisory lock. | B-023 | Concurrent edge insertion cannot commit a cycle. | §§11.2, 21.2 |
| B-025 | Implement explicit policy-gated cross-case dependencies with deadlock-safe lock ordering. | B-023 | Cross-case edge requires an allowed relationship type and cannot deadlock a two-case fixture. | §11.2 |
| B-026 | Implement `create_task`, `add_task_dependency`, and `transition_task`. | B-019, B-024 | Status/guard/version checks, event append, and outbox writes are atomic. | §23.4 |
| B-027 | Create object-backed `work_items` with route, payload reference, lifecycle, timing, attempts, keys, capabilities, and pinned policies. | B-019 | Work survives transport replacement and carries no bulk queue payload. | §11.3 |
| B-028 | Create `queue_dispatches` with deterministic transport UUID, dispatch number, supersession, request hash, and reconciliation state. | B-027 | Provider/job and work/dispatch uniqueness constraints hold. | §11.4 |
| B-029 | Create object-backed `work_attempts` with token hash, generation, exact dispatch/policies, lease, result, and settlement key. | B-027, B-028 | Attempt number is unique and plaintext token is never stored. | §11.5 |
| B-030 | Implement a reusable current-attempt/fencing validator for every worker-originated command. | B-029, A-022 | Tenant, claimant, status, current pointer, token hash, and generation must all match. | §§11.5, FR-019 |
| B-031 | Create object-backed `executions` with exact agent/runtime/model/policy/module/catalog/schema versions and stream head. | B-029, A-051 | Execution remains distinct from case/attempt/session and all identities are tenant-preserving. | §12.1 |
| B-032 | Create optional `sessions` with case/artifact access and no canonical-truth ownership. | B-031 | Session deletion/truncation cannot delete case state or evidence. | §12.2 |
| B-033 | Create ordered `execution_steps`. | B-031 | Step order is unique per execution and input/output bodies are artifact references. | §12.3 |
| B-034 | Create normalized `model_calls` with immutable lifecycle evidence and safe usage/telemetry metadata. | B-031 | Hidden chain-of-thought is absent and missing/suppressed telemetry is explicit. | §§10.5, 12.3 |
| B-035 | Create normalized `tool_calls` with exact tool version/grant and artifact-backed arguments/results. | B-031, A-056 | Secret values cannot enter arguments or trace payloads. | §12.3 |
| B-036 | Create `execution_event_stream` and execution-scoped append primitive. | B-031, A-071 | Concurrent append allocates unique positions and the same event cannot enter one stream twice. | §10.3 |
| B-037 | Implement start, step, model-call, tool-call, and finish execution commands. | B-030–B-031, B-033–B-036 | Every worker write is fenced and projection transitions are explained by immutable events. | §23.5 |

### B.3 Pinned queue adapter and shared-work protocol

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| B-038 | Run the `pg-boss` public-API spike for deterministic IDs, fetch, touch, complete/fail, dead-letter/redrive, lookup, grants, and migration. | A-017 | A versioned report and executable tests prove every required capability or block selection. | §§25.1, 36.1 |
| B-039 | Pin the exact passing `pg-boss` release and lock its dependency. | B-038 | CI fails on version drift. | §§25.1, 34 Phase B |
| B-040 | Apply the pinned queue migration with `agentdb_queue_migrator` only. | B-039, A-019 | API/coordinator core roles cannot migrate or inspect vendor tables. | §§22.2, 28.3 |
| B-041 | Grant least-privilege queue operations to queue API and coordinator roles. | B-040 | Role tests prove only the required public API operations are reachable. | §§22.2, 25.1 |
| B-042 | Benchmark tenant/capability/risk/priority queue topologies at expected scale. | B-039 | Results select a bounded topology and record queue count, latency, and isolation evidence. | §§25.2, 36.2 |
| B-043 | Implement server-derived internal routing from authenticated tenant, capability, risk, priority, and policy version. | B-042, B-027 | Client queue names cannot select a physical vendor queue. | §§11.6, 25.2 |
| B-044 | Implement deterministic dispatch creation plus outbox publication before queue send. | B-028, A-081, B-039 | Crash after commit publishes one stable vendor job; duplicate send resolves to the same ID. | §§11.4, 21.3 |
| B-045 | Implement the queue adapter's supported send operation. | B-039, B-041 | It uses public APIs only and sends opaque work/dispatch IDs, not business payloads. | §§25.1, 25.2 |
| B-046 | Implement the queue adapter's authorized atomic fetch operation. | B-039, B-041, B-043 | A tenant worker cannot fetch a foreign route; trusted broker mode reveals no foreign job. | §§11.6, 25.2 |
| B-047 | Implement exact-job touch, complete, fail, lookup, and redrive adapter operations. | B-039, B-041 | Version-specific adapter tests pass without undocumented vendor-table writes. | §25.1 |
| B-048 | Implement `dispatch_work` from semantic work through dispatch/outbox. | B-044, B-045 | Work state and durable transport intent commit atomically before publication. | §23.4 |
| B-049 | Implement the happy-path `claim_work` transaction and return the plaintext attempt token once. | B-029, B-030, B-046 | One current attempt is created for concurrent claimers and only its claimant receives the token. | §11.6 |
| B-050 | Implement pre-attempt dispositions for already settled, cancelled, dead, and superseded work. | B-049, B-047 | Vendor job completes idempotently and no semantic attempt is created. | §11.6 |
| B-051 | Implement quarantine for missing, malformed, stale, or tenant-mismatched dispatch identity. | B-049 | Reconciliation evidence and attention are committed before the vendor job completes. | §11.6 |
| B-052 | Implement claimant-specific denial with safe release or one committed deterministic replacement dispatch. | B-049, B-047 | Denial consumes no semantic attempt and interruption cannot lose the replacement. | §11.6 |
| B-053 | Implement exhausted-attempt disposition to `dead` plus attention. | B-049 | Work becomes dead before the vendor job completes and case state is not silently changed. | §11.6 |
| B-054 | Implement transient core-failure disposition with no attempt creation. | B-049 | Only bounded transport retry/expiry occurs and no false active attempt remains. | §11.6 |
| B-055 | Make replacement-dispatch/old-job completion idempotent across every crash boundary. | B-052 | Fault injection leaves either the old job or exactly one committed replacement. | §11.6 |
| B-056 | Implement `heartbeat_attempt` with transport touch followed by locked domain revalidation. | B-030, B-047 | Heartbeat never revives an expired/replaced attempt and same-generation retry is idempotent. | §11.6 |
| B-057 | Implement queue/core lease-divergence detection and reconciliation. | B-056, A-080 | A failed core extension after touch is reported and converges after bounded transport expiry. | §11.6 |
| B-058 | Implement `park_attempt` semantic transaction with checkpoint reference, wait, continuation template, and events. | B-030, B-080, B-081 | Semantic park commits before transport completion and leaves no active worker/lease. | §11.6 |
| B-059 | Implement parked-job redelivery as `already_parked`. | B-058, B-047 | Redelivery completes the job without executing work; failed completion is reconciled. | §11.6 |
| B-060 | Implement `complete_attempt` and `fail_attempt` semantic settlement. | B-030 | Attempt/work/task/event result commits before exact transport settlement. | §11.6 |
| B-061 | Implement settled-job redelivery as `already_settled`. | B-060, B-047 | Duplicate redelivery creates no execution/effect and completes idempotently. | §11.6 |
| B-062 | Implement `cancel_work` with projection, attempt, dispatch, and case-policy behavior. | B-027, B-060 | Cancellation blocks new claims and preserves active/terminal evidence. | §23.4 |
| B-063 | Implement dead-letter inspection and attention creation. | B-047, B-053 | Poison work is visible and does not silently fail the case. | §§23.4, 25.3 |
| B-064 | Implement policy-authorized redrive using a new semantic dispatch and stable work identity. | B-063, B-044 | Redrive cannot exceed semantic attempt policy or create a second action intent. | §23.4 |
| B-065 | Implement missing/duplicate vendor-job reconciliation from semantic dispatch state. | B-047, B-028, A-080 | Reconciliation safely recreates or completes transport without changing semantic identity. | §25.3 |
| B-066 | Add `/v1/tasks`, dependencies, work, attempts, and queue claim/heartbeat/park/settlement routes. | B-026, B-048–B-065, A-082 | All routes use generated contracts, internal routing, fencing, and stable errors. | §24.2 |
| B-067 | Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement. | A-087, B-037, B-066 | Adapter keeps only private recovery state and never treats local storage as shared authority. | §5.5 |

### B.4 Phase B verification

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| B-068 | Test case/object identity and wrong subtype/type/class/storage rejection. | B-003 | Both positive and all negative fixtures pass. | §33.3 |
| B-069 | Test multi-object case relationships and normalized authoritative scope/owner/assignment reads. | B-017, A-066 | One case links many objects and no writable duplicate source exists. | §33.3 |
| B-070 | Test concurrent case commands, state version, event order, and projection atomicity. | B-005, B-007 | One writer wins and loser gets a structured current-version conflict. | §33.3 |
| B-071 | Test task/execution success, completion requirements, cancellation, and reopen semantics. | B-009–B-011, B-037 | Only explicit successful completion closes; reopen preserves prior outcome. | §33.3 |
| B-072 | Test singular/plural owner and accountable overlap policies. | B-013, B-021 | Every canonical overlap/projection case is covered. | §33.3 |
| B-073 | Test concurrent claims and cross-tenant queue isolation/starvation resistance. | B-049, B-046 | One current attempt exists and Tenant A cannot affect Tenant B transport. | §33.5 |
| B-074 | Test every deterministic post-fetch disposition without attempt creation. | B-050–B-054 | Complete, quarantine, reschedule, and dead paths match the recovery matrix. | §33.5 |
| B-075 | Test replacement, heartbeat, park, and settlement crash boundaries. | B-055–B-061, B-082 | Fault injection converges and stale workers never commit. | §33.5 |
| B-076 | Test expired coordinator claim, missing/duplicate job reconciliation, dead-letter attention, and restart recovery. | A-080, B-063, B-065 | No stale coordinator acknowledgement or silent work loss occurs. | §33.5 |
| B-077 | Implement the first vertical path through deployment, tenant, organization, workspace, typed object, case, event, work, dispatch, claim, heartbeat, execution evidence, settlement, completion, restart, and second-tenant denial. | A-090, B-006–B-031, B-033–B-076 | All twelve canonical vertical-slice steps pass in one reproducible end-to-end test. | §34 First vertical implementation |
| B-078 | Create `queue_watermarks` as tenant-scoped optimistic cursors with stable route, position, version, and audit timestamps. | B-027, A-024 | Cross-tenant cursors and stale compare-and-set updates fail. | §20.6 |
| B-079 | Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`. | B-078, A-082 | Generated contract passes and a caller cannot infer or advance another tenant's cursor. | §§24.2, 24.4 |
| B-080 | Create the foundational `wait_conditions` schema required for atomic park without implementing Phase C wait-resolution behavior. | B-002, B-027 | Park can persist one tenant-bound durable wait and continuation identity; no wait resolver is introduced. | §§11.6, 14.1 |
| B-081 | Create the foundational `checkpoints` schema required for atomic park and later resume. | B-031 | Checkpoints are tenant/execution/attempt preserving, immutable where published, and can reference external artifact bodies. | §§11.6, 12.5 |
| B-082 | Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance. | B-030, B-049, B-056 | Expired attempts cannot revive; one replacement claim wins and every prior token/generation is rejected. | §§5.4, 11.5, 25.3 |
| B-083 | Run and record the Phase B gate. | B-077, B-079, B-082 | Concurrent/crash suite and a complete case/work/execution path pass. | §34 Phase B |

## Phase C — long-running coordination

### C.1 Waits, schedules, signals, and collaboration

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| C-001 | Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules. | B-080 | Predicate data is schema-validated and wait identity is tenant-preserving. | §14.1 |
| C-002 | Implement `create_wait`, `satisfy_wait`, and `cancel_wait`. | C-001, B-030 | Commands are fenced when worker-originated, emit events, and dispatch one continuation. | §23.6 |
| C-003 | Implement human-approval wait expiry as explicit expiry/escalation, never approval. | C-002 | Virtual-time expiry creates the configured signal/attention and no approval decision. | §14.1 |
| C-004 | Implement event/external-status wait matching with typed correlation keys. | C-002, A-077 | Duplicate inbound evidence satisfies a wait once and ambiguous matching creates attention. | §14.1 |
| C-005 | Create versioned `schedules` with timezone, misfire, template, validity, and deduplication. | A-080 | Schedule revisions preserve history and vendor scheduling is noncanonical. | §14.1 |
| C-006 | Create durable one-occurrence `timers`. | C-005 | Each due occurrence has one stable identity and terminal state. | §§14.1, 20.6 |
| C-007 | Implement create/revise/disable schedule commands. | C-005 | Revisions are versioned and disabled schedules create no future timer. | §23.4 |
| C-008 | Implement create/cancel timer commands. | C-006 | Cancellation and repeated creation are idempotent. | §23.4 |
| C-009 | Implement fenced due-timer claim and one continuation dispatch. | C-006, A-080, B-044 | Coordinator crash produces at most one semantic continuation. | §§14.1, 21.6 |
| C-010 | Prove parked/waiting work retains no active queue lease, process, model call, or transaction. | B-058, C-001 | Resource inspection remains empty throughout a virtual multi-month wait. | §§14.1, FR-020 |
| C-011 | Create `signal_types` and immutable `signal_type_versions`. | A-069 | Namespaced schema, defaults, normalizer, and compatibility are versioned. | §14.2 |
| C-012 | Create object-backed `signals` with source, recoverability, relationships, normalization hashes, status, and supersession. | C-011 | Re-normalization creates a superseding signal and never mutates history. | §14.2 |
| C-013 | Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources. | C-011 | Raw error strings are converted to stable schema-valid codes by pinned versions. | §14.2 |
| C-014 | Implement controller routing for all five recoverability classes. | C-012 | Each class produces only its allowed retry, replan, wait, escalation, or failure response. | §14.2 |
| C-015 | Implement `ingest_signal` through inbox deduplication and typed event emission. | A-077, C-012 | Duplicate source IDs return one signal/event result and arbitrary case facts remain impossible. | §§10.6, 23.3 |
| C-016 | Create object-backed `attention_items` with severity, owner, due time, relationships, and resolution state. | B-002 | High-severity unresolved attention is queryable by completion policy. | §14.3 |
| C-017 | Implement request/resolve attention commands. | C-016 | Resolution requires authority, records evidence/decision, and preserves the request. | §23.6 |
| C-018 | Create append-only object-backed `decisions` with authority, policy, evidence, alternatives, concise rationale, interval, and supersession. | C-016, A-027 | Hidden chain-of-thought fields are absent and mutation fails. | §14.3 |
| C-019 | Implement `record_decision` and supersession. | C-018 | Decision authority and evidence are validated; new decisions supersede without editing old ones. | §23.6 |
| C-020 | Create object-backed `handoffs` with source/destination, scope, evidence, manifest, lifecycle, and events. | B-019 | Delegation history remains durable and direct chat cannot substitute for it. | §14.4 |
| C-021 | Implement create/accept/reject/expire/complete handoff commands. | C-020 | Every edge validates destination authority and emits an attributed event. | §§14.4, 23.6 |
| C-022 | Create object-backed `communications` with channel, participants, external IDs, artifact versions, action reference, and lifecycle. | B-002 | Draft and sent bodies are separate immutable versions; `sent` requires provider/reconciliation evidence. | §13.8 |
| C-023 | Implement `record_communication` and inbound deduplication. | C-022, A-077 | Repeated external message ID creates one communication and accepted event. | §23.6 |

### C.2 Proposals, preferences, policies, and state machines

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| C-024 | Create object-backed `proposals`, immutable `proposal_versions`, and ordered typed `proposal_operations`. | A-027, B-002 | Submitted versions cannot mutate and operations cannot contain arbitrary patches/SQL. | §21.2 |
| C-025 | Implement create, revise, submit, withdraw, and expiry proposal commands. | C-024 | Revision creates a superseding version and never edits a submitted version. | §§21.2, 23.6 |
| C-026 | Implement request-revision, accept, and reject proposal commands. | C-025, C-019 | Acceptance revalidates all base versions, policies, capabilities, and invariants atomically. | §§21.2, 23.6 |
| C-027 | Implement competing-proposal closure according to a versioned selection policy. | C-026 | Accepting/rejecting one version closes competitors deterministically. | §21.2 |
| C-028 | Create `preferences` and `preference_bindings` with version, scope, priority, validity, provenance, classification, and conflict rule. | A-058 | Preferences enter context but cannot grant a tool or suppress policy. | §15.2 |
| C-029 | Create stable `policies`, immutable `policy_versions`, `policy_bindings`, and `policy_evaluations`. | A-053, A-027 | Exact inputs/results/evaluator versions are reproducible and sensitive inputs remain artifacts. | §15.3 |
| C-030 | Spike and select the bounded deterministic policy/guard expression engine. | C-029 | Security review proves no arbitrary SQL/code execution and records compatibility/versioning behavior. | §§15.3, 36.3 |
| C-031 | Implement policy publication, checksum, test-vector validation, and signed evaluator registration. | C-030 | Invalid tests/checksum/signature block publication. | §15.3 |
| C-032 | Implement deterministic policy binding collection and conflict resolution. | C-029, C-031 | Non-overridable rules, deny precedence, obligation union, signal deduplication, specificity, and fail-closed conflict all pass fixtures. | §15.4 |
| C-033 | Create `state_machines`, immutable `state_machine_versions`, `state_machine_states`, `state_machine_transitions`, `state_machine_bindings`, and optional `state_machine_instances`. | C-029 | Versions capture subject types, terminals, guards, requirements, timeout/escalation, events, and compatibility. | §16.2 |
| C-034 | Implement state-machine publication and deterministic validation. | C-033, C-031 | Unreachable/duplicate states, invalid guards, and missing event types fail publication. | §16.2 |
| C-035 | Implement the generic atomic transition command. | C-032, C-034, B-005 | Context, lock/CAS, pinned versions, guard/evidence/idempotency, projection, event, signal/wait/action/outbox commit together. | §16.3 |
| C-036 | Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions. | C-035, B-007, B-026 | Every accepted transition records the exact versions used. | §§15.4, 16 |

### C.3 Checkpoints, resume, and Phase C verification

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| C-037 | Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version. | A-027, B-031, B-081 | A checkpoint contains no Python stack, transaction, or replay command. | §12.4 |
| C-038 | Implement `create_checkpoint` with current attempt fencing. | C-037, B-030 | Checkpoint and event commit atomically and stale workers fail. | §23.5 |
| C-039 | Implement resume-format and runtime/model/tool/policy/module/catalog/schema compatibility checks. | C-037 | Incompatible formats reject or use an explicit migration; execution mode cannot change. | §§12.4, 12.5 |
| C-040 | Implement safe resume orchestration from checkpoint and current canonical truth. | C-038, C-039, B-049, B-031 | Resume rereads state, reconciles uncertain effects, reconstructs context hook, and links new attempt/execution. | §12.5 |
| C-041 | Apply the fencing validator to every case/task/evidence/execution/wait/handoff/attention/action worker mutation. | B-030, C-002, C-017, C-021, C-038 | A stale-token matrix proves no worker endpoint is omitted. | §§11.5, 33.5 |
| C-042 | Build a six-month virtual-time scenario covering time/event/human waits, runtime replacement, reopen, dependency invalidation, and deterministic completion. | C-003–C-041 | The case uses no active resource while waiting and produces one reproducible timeline. | §§33.3, 34 Phase C |
| C-043 | Test email, webhook, upload, API, chat, and schedule ingress convergence on one canonical case. | C-004, C-015, C-023, C-046 | Same source/object lifecycle resolves once; ambiguity is quarantined or creates attention. | §§10.6, 33.3 |
| C-044 | Test proposal immutability, revision, competing-version closure, and supervisor least privilege. | C-024–C-027 | Supervisor uses ordinary explicit authority and cannot bypass commands. | §§21.2, 33.8 |
| C-045 | Test policy conflict precedence and all state-machine transition requirements. | C-032–C-036 | Broader deny cannot be narrowed silently and forbidden transitions fail closed. | §§15, 16 |
| C-046 | Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, and schedule sources. | A-057, B-006, C-004, C-015, C-023 | Every ingress path uses the same idempotent source/object/case resolution; ambiguity quarantines or creates attention instead of duplicating a case. | §10.6 |
| C-047 | Register wait, communication, decision, attention, and checkpoint completion/cancellation checks with the typed case requirement registry. | B-008, B-009, B-080, B-081, C-001, C-013, C-023, C-037 | Case completion/cancellation reports each unmet coordination requirement without hard-coded references to unavailable Phase D objects. | §§9.3, 9.6 |
| C-048 | Run and record the Phase C gate. | C-041–C-047 | No active resource during waits, stale-worker fencing on every command, and a reproducible timeline pass. | §34 Phase C |

## Phase D — safe effects, context, and evidence

### D.1 Artifact storage and immutable evidence

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| D-001 | Spike and select standalone object storage plus envelope-encryption implementation. | A-010 | Decision includes least privilege, versioning, retention, signed access, backup/restore, and failure tests. | §§13.7, 22.8, 36.4 |
| D-002 | Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations. | D-001 | Adapter never accepts arbitrary caller URIs or logs bodies/credentials. | §§5.3, 13.7 |
| D-003 | Create object-backed `artifacts` with immutable versions, size, URI, hash, signature, creator, source, classification, retention, legal hold, and publication state. | A-060, D-002 | New content creates a new row; published versions cannot mutate. | §13.7 |
| D-004 | Create `artifact_links` to all canonical target types. | D-003 | Every link is tenant-preserving, typed, attributable, and access controlled. | §13.7 |
| D-005 | Implement bounded artifact upload/finalize/download commands. | D-002–D-004, A-082 | Hash/size/classification are verified and downloads are reauthorized by purpose. | §§5.3, 13.7 |
| D-006 | Implement legal-hold and retention overlays without rewriting hashed event fields. | D-003 | Payload erasure preserves commitments and unauthorized deletion fails. | §§10.4, 22.8 |
| D-007 | Add artifact object-store version/hash reconciliation. | D-002, D-003, A-080 | Missing, changed, or extra bodies create findings/attention without altering canonical metadata. | §29.2 |

### D.2 Context items, policy resolution, manifests, and compiled snapshots

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| D-008 | Create versioned `context_items` with authority class, artifact/reference, hash, provenance, validity, supersession, classification, retention, and schema version. | D-003, A-027 | Derived context cannot overwrite canonical typed state. | §13.1 |
| D-009 | Create typed `context_links` to objects, cases, tasks, artifacts, principals, policies, and domain resources. | D-008 | Retrieval applies the intersection of principal, object/case, item, artifact, purpose, and retention access. | §13.2 |
| D-010 | Create stable `context_policies` and immutable `context_policy_versions`. | C-029 | Versions encode authority selection, ranking, recency, diversity, redaction, classification, budgets, modes, inclusions, compatibility, and tests. | §13.3 |
| D-011 | Create `context_policy_bindings` with exact scope, rank, priority, validity, primary/overlay mode, and provenance. | D-010 | Module-defined scopes require a signed declared rank. | §13.3 |
| D-012 | Implement primary-binding resolution in the canonical thirteen-rank order. | D-011 | First populated rank wins; priority applies only within rank; equal conflict fails closed. | §13.3 |
| D-013 | Implement mandatory-overlay composition. | D-011 | Most restrictive classification, minimum budgets, inclusion union, and exclusion rules are deterministic. | §13.3 |
| D-014 | Create immutable `context_manifests` and ordered `context_manifest_items`. | D-008–D-013 | Manifest records complete resolved policy set, exact versions/watermarks, hashes, redactions, exclusions, and budget. | §13.4 |
| D-015 | Implement `create_context_manifest` with authorization, selection, ranking, budget, and resolution hash. | D-014 | Repeating against pinned state produces the same manifest hash. | §§13.4, 23.5 |
| D-016 | Implement live-reference reauthorization before compilation and trust-boundary use. | D-015 | Revoked access after selection prevents compilation/provider/tool use. | §13.4 |
| D-017 | Create immutable `compiled_context_snapshots` with rendered artifact/hash, template/compiler/model/tokenizer versions, counts, and redaction result. | D-003, D-014 | Snapshot records exactly what was sent and is not replaced by the request `Context` envelope. | §13.5 |
| D-018 | Implement `record_compiled_context`. | D-017, B-030 | Current attempt and manifest are validated; body remains in object storage. | §23.5 |
| D-019 | Implement canonical context precedence for current mode. | D-015 | Typed state, hard rules, decisions, request, evidence, instructions, preferences, summaries, and hypotheses order exactly as specified. | §13.6 |
| D-020 | Implement historical and hybrid context modes with explicit labels. | D-015 | Current and historical facts never mix silently. | §13.6 |
| D-021 | Add module historical-strategy registration and `historical_version_unavailable`. | D-020 | Missing exact historical proof fails rather than substituting a current row. | §13.6 |
| D-022 | Add `/v1/context/items`, manifest, compiled-snapshot, and authorized context/artifact query routes. | D-008–D-021, A-082 | Generated contract and classification-negative tests pass. | §24.2 |

### D.3 External action intent, dispatch, reconciliation, and compensation

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| D-023 | Create object-backed `actions` with subject scope, risk, intent, lifecycle, current attempt, state machine, compensation link, preparer, and version. | B-002, B-019, C-036 | Action identity remains separate from work, execution, tool call, and attempt. | §17.1 |
| D-024 | Create immutable one-per-action `action_intents`. | D-023, A-055, D-003 | Intent contains exact tool/provider/account, artifact/hash, keys, requirements, policies, and attribution; runtime update fails. | §17.1 |
| D-025 | Enforce provider/account/operation/idempotency effect uniqueness across principals and executions. | D-024 | Concurrent duplicate preparation yields one effect identity. | §17.1 |
| D-026 | Create one `action_provider_operations` row per action with stable preallocated and provider-issued identity. | D-024 | Composite keys prevent duplicated provider/account/operation fields from disagreeing with intent. | §17.1 |
| D-027 | Create fenced `action_attempts` for dispatch and reconciliation. | D-026 | Attempt number and action/provider-operation composite constraints hold; token is stored only as a hash. | §17.3 |
| D-028 | Implement `prepare_action` with capability, risk, policy, state, input, intent, operation, and event atomicity. | D-023–D-027, C-032 | No provider call occurs and duplicate effect identity is rejected/deduplicated. | §§17.3, 23.7 |
| D-029 | Implement approval/rejection with separation of duty and expiry. | D-028, C-019 | Preparer cannot self-approve when policy forbids it; expired approval never authorizes dispatch. | §§17.1–17.3 |
| D-030 | Implement `begin_action_attempt` with full revalidation, fenced token, current pointer, and `dispatching` commit. | D-029 | Database commit completes before any provider call and returns token once. | §§17.3, 23.7 |
| D-031 | Implement provider dispatch through exact tool/account binding and artifact-backed evidence. | D-030 | Request uses the preallocated identity and no secret enters DB/log/trace. | §§17.3, 17.4 |
| D-032 | Implement `record_action_result` for success and proved failure. | D-030, D-031 | Only current action token can settle; response evidence and events are immutable. | §23.7 |
| D-033 | Implement `mark_action_unknown` after possible dispatch. | D-030 | Timeout cannot become ordinary failure/cancellation and creates reconciliation-required evidence. | §§17.2, 17.3 |
| D-034 | Implement `begin_action_reconciliation` with its own fenced attempt. | D-033 | Only `unknown`/reconciliation-required actions qualify and one current reconcile token is returned. | §23.7 |
| D-035 | Implement `reconcile_action` for applied-success, applied-failure, not-applied, and still-ambiguous outcomes. | D-034 | Lookup happens outside the command; evidence and transition are token-fenced and deterministic. | §§17.3, 23.7 |
| D-036 | Implement retry after proved `not_applied` using a new attempt and the same action/provider/idempotency identity. | D-035 | Non-idempotent retry is impossible before reconciliation and creates no new intent/operation. | §17.3 |
| D-037 | Implement signed provider callback ingestion through inbox and unique provider-operation resolution. | A-077, D-026 | Callback deduplicates, locks operation/action, and records immutable evidence with service authority. | §17.3 |
| D-038 | Implement deterministic callback-versus-reconciliation precedence. | D-034, D-037 | Delayed matching callback settles once; duplicate is recorded; conflict creates attention without rewrite. | §17.3 |
| D-039 | Implement `cancel_action` for pre-dispatch states only. | D-028, D-033 | A dispatching action becomes unknown/reconciled, never falsely cancelled. | §§17.3, 23.7 |
| D-040 | Implement `prepare_compensation` as a separately authorized new action. | D-028, D-039 | Original intent/operation is untouched and at most one nonterminal compensation exists. | §17.3 |
| D-041 | Implement compensation supersession and original-action projection transitions. | D-040 | Dispatch/success/failure/ambiguity/waiver produce exactly the documented original states. | §17.3 |
| D-042 | Add `/v1/actions` prepare, approve/reject, attempt, result, unknown, reconcile, cancel, and compensate routes. | D-028–D-041, A-082 | All routes use current tokens where required and generated fixtures cover every state. | §24.2 |
| D-043 | Implement opaque credential/account handles and secret-manager integration. | A-055, D-031 | Database, API responses, errors, logs, traces, and artifacts contain no plaintext credentials. | §§17.4, 22.8, FR-033 |

### D.4 Evaluation, integrity, retention, and Phase D verification

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| D-044 | Create object-backed `evaluations` with exact target/version, evaluator, criteria, scores, verdict, confidence, evidence, lifecycle, and supersession. | D-003, A-051 | Finalized evaluation is immutable and reevaluation creates a linked new record. | §19.3 |
| D-045 | Implement `record_evaluation` at component, task, workflow, and complete-case levels. | D-044 | Complete-case outcome remains distinct from one correct model response. | §§19.3, 23.8 |
| D-046 | Define the golden-case dataset format for state, inputs, documents, tasks, decisions, failures, actions, communications, and outcomes. | D-003, D-044 | Dataset pins all compared agent/model/tool/policy/state-machine/schema versions. | §19.5 |
| D-047 | Select and record the first production domain module, then seed its golden-case set. | D-046 | A decision record names the selected module and criteria; at least one full representative case has reviewable expected intermediate and final outcomes. | §36.8 |
| D-048 | Create `integrity_anchors` with scope/range, encoding, root, signer/key, signature, write-once locator, and verification state. | A-075, D-002 | Anchor key is external and every stored anchor verifies independently. | §10.4 |
| D-049 | Implement periodic case, execution, and tenant-audit stream anchoring. | B-005, B-036, A-075, D-048 | Production profile cannot report full assurance without required external anchors. | §10.4 |
| D-050 | Implement stream/hash/anchor verification commands. | D-048, D-049 | Deliberate envelope, attribution, stream, or external-anchor mutation is detected. | §10.4 |
| D-051 | Implement bounded audited retention deletion with legal-hold checks, tombstone/proof, and authorized-gap manifest. | D-006, A-080 | Deletion never rewrites hashed fields and verification distinguishes authorized gaps. | §10.4 |
| D-052 | Test immutable event/attribution/relationship mutation denial and correction-head integrity. | A-072–A-074, D-050 | All §33.4 mutation/correction cases pass under every runtime role. | §33.4 |
| D-053 | Test concurrent case/execution ordering, canonical encoding, multi-stream attribution, and trusted-anchor tamper detection. | B-005, B-036, D-050 | All ordering/hash assertions in §33.4 pass. | §33.4 |
| D-054 | Test trace retrieval for exact agent/model/tool/policy/context/evidence versions with secret exclusion. | B-031, B-033–B-037, D-017, D-043 | Trace is complete, attributable, and redacted. | §33.4 |
| D-055 | Test every action safety scenario: intent-first, duplicate effect, approval, timeout, reconcile, stale token, callback race, cancellation, and compensation. | D-028–D-043 | Every bullet in §33.6 has a deterministic integration test. | §33.6 |
| D-056 | Test context access, classification, precedence, budget, binding conflict, overlays, reproducibility, and historical failure. | D-008–D-022 | Every bullet in §33.7 passes with positive and negative fixtures. | §33.7 |
| D-057 | Test complete-case evaluation using the golden case, including required evidence and unresolved action/attention failures. | B-009, D-045–D-047 | Completion and evaluation agree on the full case outcome. | §§9.6, 19.3 |
| D-058 | Implement authorized historical queries by event sequence or time without mutating projections. | B-005, B-036, D-020 | Results use immutable evidence and explicit historical versions; querying dispatches no work or action. | §26 |
| D-059 | Implement a versioned deterministic case projection reducer that writes only to an isolated candidate projection. | D-058, D-050 | Rebuild verifies snapshot/stream hashes and cannot target the live projection directly. | §26 |
| D-060 | Implement controlled candidate-versus-live comparison and coordinator-only projection replacement. | D-059, A-080 | Replacement requires a successful comparison, fenced coordinator claim, authorization, and audit event. | §26 |
| D-061 | Implement decision replay against recorded inputs as a new experiment/evaluation. | D-044, D-058 | Replay commits no historical state or external effect and preserves the original outcome. | §26 |
| D-062 | Test historical query, projection rebuild, decision replay, and execution resume as four distinct operations. | D-058–D-061, C-040 | None of the four paths replays a historical queue dispatch or external action. | §26 |
| D-063 | Register action, artifact, evaluation, evidence, and context completion/cancellation checks with the typed case requirement registry. | B-008, B-009, C-047, D-003, D-008, D-024, D-045 | Complete/cancel decisions enumerate every unmet Phase D requirement and never falsely cancel a possibly dispatched external action. | §§9.3, 9.6 |
| D-064 | Run and record the Phase D gate. | D-052–D-057, D-063 | Ambiguous-provider, compensation, context reproduction, and complete-case evaluation scenarios pass. | §34 Phase D |

## Phase E — domain platform

### E.1 Semantic catalog, reference data, and signed modules

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| E-001 | Populate and govern semantic schema metadata over the Phase A catalog foundation, including physical target, owner/version, purpose, authority, mutability, registration, access, scale, status, and checksum. | A-102–A-104 | Every cataloged schema object has one mutability class. | §§18.1, 18.5 |
| E-002 | Populate and govern column semantic metadata over the Phase A catalog foundation, including stable identity, type, units, sensitivity, meaning, quality, key/relationship, usage, and deprecation. | A-103, E-001 | Catalog can distinguish safe context/search/export/aggregation fields. | §18.1 |
| E-003 | Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables. | E-001, A-064, A-069, C-011, C-029 | No duplicate writable semantic store exists. | §18.1 |
| E-004 | Implement schema introspection plus reviewed semantic annotation refresh. | E-001, E-002 | Physical/catalog disagreement is detected and blocks upgrade completion. | §18.1 |
| E-005 | Implement one bounded versioned catalog-bundle artifact for tenant/workspace/module scope. | E-003, E-004, D-003 | Bundle includes authorized objects, tables, columns, relationships, types, commands, policies, examples, checksums, and compatibility. | §18.1 |
| E-006 | Add `/v1/catalog` and `/v1/catalog/bundle` routes with bounded authorization. | E-005, A-082 | Agents can understand a domain without raw `information_schema` or hundreds of calls. | §24.2 |
| E-007 | Create immutable `reference_sets` and `reference_values` with validity, provenance, override policy, and replacement links. | E-001 | Domain keys use stable values, not labels, for lifecycle/authorization. | §18.4 |
| E-008 | Implement module registry lifecycle and installation metadata over the Phase A module tables. | A-099–A-101, E-001 | Bundle signature, SQL checksums, dependencies, compatibility, retention, commands, catalogs, seeds, and tests are represented. | §§18.2, 20.10 |
| E-009 | Implement module signature and dependency verification. | E-008 | Unsigned, altered, incompatible, or missing-dependency bundles fail before migration. | §18.2 |
| E-010 | Implement idempotent `install_module`. | E-009, A-019 | Only explicitly selected modules install; schema, catalog, commands, seed, tests, and version commit consistently. | §§18.2, 23.8 |
| E-011 | Implement `upgrade_module` with tenant/module lock and immutable checksums. | E-010 | Concurrent upgrades serialize and failed migration never reports installed. | §§21.2, 23.8 |
| E-012 | Implement policy-safe `disable_module`. | E-010 | Disable respects live references, compatibility, retention, and historical reconstruction. | §23.8 |
| E-013 | Add module lint rules for typed columns, PKs, natural keys, FKs, tenant keys, money/currency, bitemporal fields, lifecycle, catalog docs, derived separation, and bounded JSONB. | E-008 | A violating fixture fails with one finding per modeling norm. | §18.3 |
| E-014 | Add read-contract lint rules for authorization scope, keyset pagination, bounded scans, stable cursors, prepared set operations, examples, and indexes. | E-008 | Unbounded or offset-based high-volume fixture queries fail. | §18.3 |
| E-015 | Add historical-version strategy validation for every context-addressable module object. | E-008, D-021 | Module publication fails without immutable, bitemporal, reducer, or snapshot strategy. | §§13.6, 18.3 |

### E.2 Starter domain modules

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| E-016 | Build the shared identity/party/organization foundation module. | E-010, E-013 | Typed entities, object registrations, commands, catalog, migration, and tests install in one tenant schema. | §18.2 |
| E-017 | Build the contact and address module on the shared foundation. | E-016 | Natural keys, temporal validity, classification, context history, and catalog tests pass. | §§18.2, 34 Phase E |
| E-018 | Build the optional product/catalog module. | E-016 | Install/disable lifecycle, typed object identity, reference sets, and contract tests pass. | §18.2 |
| E-019 | Build the optional order module. | E-018 | Typed order state, money/currency, relationships, events, and history tests pass. | §18.2 |
| E-020 | Build the optional invoicing/payment module. | E-016 | Typed financial state, separation-of-duty hooks, actions, and retention tests pass. | §18.2 |
| E-021 | Build the optional project/deliverable module. | E-016 | Typed lifecycle, relationships, tasks/cases, and catalog tests pass. | §18.2 |
| E-022 | Build the optional shipment/fulfilment module. | E-018, E-019 | Typed lifecycle, external references, events, and action hooks pass. | §18.2 |
| E-023 | Build one complete procurement or service-operations case module. | E-016, E-017, D-047 | Module provides case type, typed objects, policies, state machine, tasks, actions, context, evaluations, and golden case end to end. | §§18.2, 34 Phase E |

### E.3 Ingestion, derived analytics, evaluations, and learnings

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| E-024 | Create `ingestion_sources` with source schema/version, identity, authorization, and lifecycle. | E-001 | Only authorized versioned sources can create batches. | §19.1 |
| E-025 | Create idempotent `import_batches` with checksum, time range, status, key, counts, and reconciliation totals. | E-024 | Duplicate key/checksum returns one batch; conflicting checksum fails. | §19.1 |
| E-026 | Create `import_records` with raw artifact/payload, natural key, source event, transform result, canonical mappings, quarantine, and signals. | E-025, D-003 | Raw evidence is immutable and malformed input is quarantined, not coerced. | §19.1 |
| E-027 | Implement record-intent and raw-evidence ingestion steps. | E-025, E-026 | No canonical write occurs before durable batch/raw evidence. | §19.1 |
| E-028 | Implement validate/normalize and natural-identity resolution steps. | E-026, A-057 | Validation is versioned and ambiguity creates quarantine/attention. | §19.1 |
| E-029 | Implement typed-domain command application plus event/provenance append. | E-028, E-010 | Ingestion uses module commands, not general DML, and maps canonical IDs. | §19.1 |
| E-030 | Implement batch source/accepted/rejected/duplicate reconciliation and raw retention. | E-029 | Totals balance exactly and policy controls raw expiration. | §19.1 |
| E-031 | Create `derived_datasets` with definition, tenant/classification/retention/export policy, source contract, and lifecycle. | E-001 | Derived builder has no canonical write authority. | §19.2 |
| E-032 | Create `dataset_builds` with watermark, lineage, status, freshness, error, and output references. | E-031 | Failed refresh marks data stale and prior lineage remains queryable. | §19.2 |
| E-033 | Implement rebuildable process-mining projections from canonical events and streams. | E-032, B-005, B-036 | Rebuild reproduces projection and cannot mutate source truth. | §19.2 |
| E-034 | Implement case/task/agent/action/evaluation metrics and quality/anomaly summaries. | E-032 | Every row carries source watermark/build lineage and tenant policy. | §19.2 |
| E-035 | Create object-backed `learnings` with evidence, hypothesis, scope, proposal, plan, golden set, risk, and full lifecycle. | D-044, D-047 | A learning cannot directly mutate production behavior. | §19.4 |
| E-036 | Implement propose, review, accept, reject, and supersede learning commands. | E-035, C-019 | Every transition emits the required namespaced event/signal and is idempotent. | §§19.4, 23.8 |
| E-037 | Implement experiment start/completion/failure transitions. | E-036 | Failed experiment records evaluation/signal and cannot advance as successful. | §19.4 |
| E-038 | Implement rollout start, pause, resume, failure, and completion transitions. | E-037 | Every state/event matrix edge is enforced and requires affected versioned resources. | §19.4 |
| E-039 | Add `/v1/evals`, `/v1/learnings`, and installed-module routes. | D-045, E-036–E-038, A-082 | Generated contract covers complete lifecycle and stable missing-capability errors. | §24.2 |

### E.4 Optional projections and Phase E verification

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| E-040 | Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection. | E-031, D-009 | Projection obeys effective access and never becomes canonical context truth. | §30 |
| E-041 | Add optional read-only tenant-bound cost-limited text-to-SQL. | E-006, E-014 | Generated plan cannot write, bypass views, or run unbounded queries. | §30 |
| E-042 | Add optional dynamic interface descriptors generated from catalog and policy. | E-005 | Interface metadata never grants authorization. | §30 |
| E-043 | Add optional graph projection for relationship exploration/process mining. | E-033, A-065 | Projection rebuilds from canonical data and grants no graph-reachability authority. | §30 |
| E-044 | Add optional analytics-only automated derived-dataset design. | E-031 | Builder cannot write transactional schemas. | §30 |
| E-045 | Add optional experiments comparing exact agent/model/tool/policy/schema versions. | D-044, E-032 | Results create experiment/evaluation records and never rewrite history. | §30 |
| E-046 | Add optional knowledge/learning module capability negotiation. | E-008, E-039 | Absent modules return stable `capability_not_installed`. | §30 |
| E-047 | Test typed module installation, catalog/physical consistency, and tenant opt-in. | E-010–E-017, E-023 | Installation produces one typed object module and no unselected module. | §§33.8, 34 Phase E |
| E-048 | Test ingestion idempotency, quarantine, natural-key mapping, provenance, and exact count reconciliation. | E-024–E-030 | Source, accepted, rejected, and duplicate totals balance under retries. | §§19.1, 34 Phase E |
| E-049 | Test derived-data rebuild, stale marking, lineage, policy, and no-write isolation. | E-031–E-034 | Derived role cannot change canonical truth. | §§19.2, 34 Phase E |
| E-050 | Test every learning state/event edge including failed experiment and paused/failed rollout. | E-035–E-038 | The complete matrix in §19.4 and §33.8 passes. | §33.8 |
| E-051 | Run and record the Phase E gate. | E-047–E-050 | Typed object module, catalog consistency, raw-data reconciliation, and derived-data isolation pass. | §34 Phase E |

## Phase F — governed evolution

### F.1 Execution modes, scratch, proposals, and deterministic judge

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| F-001 | Enforce immutable execution mode (`execution` or `schema_planning`) and exact authorizing grant. | B-031, C-039 | Mode change requires a new execution/grant and checkpoint resume cannot switch mode. | §18.6 |
| F-002 | Separate execution-mode, schema-planning, judge, approver, and migration-executor capabilities. | F-001, A-016 | No requester can grant itself migration authority or combine incompatible capabilities. | §18.6 |
| F-003 | Create `schema_change_requests` with business need, tenant/module scope, requester, lifecycle, and current revision. | E-001 | Requests are attributable and contain no executable arbitrary SQL. | §18.6 |
| F-004 | Create immutable `schema_change_revisions` with base versions/checksums, dependencies, data snapshot, targets, plans, and content hash. | F-003, A-027 | Submitted revision cannot mutate. | §18.6 |
| F-005 | Create ordered typed `schema_change_operations`. | F-004 | Operations use an allowlisted typed vocabulary and cannot target protected class from tenant workflow. | §18.6 |
| F-006 | Create `schema_validation_runs` and immutable findings. | F-004 | Findings pin exact revision, judge version/configuration, inputs, outputs, and evidence. | §18.6 |
| F-007 | Create `schema_migration_runs` with executor, approved revision, base CAS, steps, recovery, and result. | F-004 | A failed run cannot report the revision/module installed. | §18.6 |
| F-008 | Create `scratch_environments` with isolated namespace/database, owner capability, quota, TTL, status, and cleanup evidence. | F-002 | Scratch has no production grants and expires through fenced cleanup. | §§6.3, 18.5 |
| F-009 | Spike and select tenant-module migration runner and scratch-isolation mechanism. | F-008 | Decision includes concurrency, online backfill, cleanup, least privilege, restore, and scale evidence. | §§18.6, 36.5 |
| F-010 | Implement scratch provision, load representative data/statistics, validate, and destroy operations. | F-008, F-009, A-080 | Interrupted lifecycle converges and no scratch write reaches production. | §18.6 |
| F-011 | Implement schema-change risk classification for Classes 1–4. | F-005 | Every typed operation gets semantic and operational risk; Class 4 tenant execution is rejected. | §18.7 |
| F-012 | Implement database-judge protected-schema, RLS, ownership, destructive-data, extension, and dynamic-SQL checks. | F-006, F-011 | Unsafe fixtures fail deterministically. | §§18.6, 18.7 |
| F-013 | Implement semantic catalog compatibility and object-registration checks. | F-006, E-004, F-011 | Physical/catalog/object contract divergence fails. | §§18.6, 18.7 |
| F-014 | Implement operational impact estimates for locks, scans, runtime, disk, WAL, replication lag, cancellation, and thresholds. | F-006, F-011 | Large/index changes require measured online strategy and recovery plan. | §18.7 |
| F-015 | Run module, representative-data, and golden-case tests in validation. | F-006, F-010, D-047 | Validation report links every test and exact base/revision. | §18.6 |
| F-016 | Implement revision rebase after schema/catalog/module drift. | F-004, F-013 | Drift invalidates old validation/approval and produces a new superseding revision. | §18.6 |

### F.2 Approval, restricted execution, catalog activation, and Phase F verification

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| F-017 | Implement `submit_schema_change` and `submit_schema_revision`. | F-003–F-005, F-001 | Only schema-planning mode may submit; exact immutable content hash is returned. | §23.8 |
| F-018 | Implement `record_schema_validation` for judge-only authority. | F-006, F-012–F-015 | Caller cannot alter revision and every finding is immutable. | §23.8 |
| F-019 | Implement risk-based approval policy and `approve_schema_revision`. | F-018, C-019 | Class 1 may follow policy automation; Classes 2–4 require configured stronger review. | §§18.7, 23.8 |
| F-020 | Revalidate exact base schema/catalog/module versions immediately before execution. | F-019, F-016 | Any drift atomically blocks execution. | §18.6 |
| F-021 | Implement restricted executor allowlist and one-approved-revision scope. | F-007, F-020, A-016 | Executor cannot run arbitrary DDL or a second revision. | §18.6 |
| F-022 | Implement expand migration orchestration. | F-021 | Additive structures apply under thresholds and record immutable step evidence. | §18.7 |
| F-023 | Implement bounded resumable backfill orchestration. | F-022, A-080 | Work is fenced, restartable, rate-limited, and reconciles counts/checksums. | §18.7 |
| F-024 | Implement constraint validation and compatibility observation. | F-023 | Validation can pause/fail safely and captures lock/lag/runtime evidence. | §18.7 |
| F-025 | Implement explicitly authorized contract migration. | F-024 | Destructive/contract step cannot run before compatibility and approval gates. | §18.7 |
| F-026 | Implement forward-fix/restore recovery recording rather than trusting a nominal down migration. | F-021–F-025 | Failure leaves an explicit recovery state and immutable plan/result evidence. | §18.7 |
| F-027 | Refresh semantic catalog and compare it with physical schema after migration. | F-025, E-004 | Tenant/module activation remains blocked until checksums and semantics agree. | §18.6 |
| F-028 | Run post-migration validation and record success/recovery governance events. | F-026, F-027 | Only complete successful validation marks the revision installed. | §18.6 |
| F-029 | Add schema-change request/revision/validation/approval routes. | F-017–F-020, A-082 | Generated contract exposes no production-DDL endpoint to runtime agents. | §24.2 |
| F-030 | Test runtime DDL denial and execution/schema-planning capability separation. | F-001, F-002, F-021 | Every incompatible mode/grant combination in §33.8 fails. | §33.8 |
| F-031 | Test scratch isolation and unsafe protected/RLS/destructive judge rejection. | F-010–F-015 | Scratch cannot reach production and unsafe fixtures cannot be approved. | §33.8 |
| F-032 | Test immutable revisions/operations, rebase-on-drift, and concurrent revision serialization. | F-016–F-020 | Old approval is invalid after drift and concurrent writers produce one valid base. | §33.8 |
| F-033 | Test physical/catalog agreement and failed-migration non-installation. | F-026–F-028 | Deliberate drift/failure blocks activation and preserves recovery evidence. | §33.8 |
| F-034 | Run and record the Phase F gate. | F-030–F-033 | An agent-proposed safe change reaches production only after deterministic validation and approval; unsafe changes fail. | §34 Phase F |

## Phase G — hosted migration and hardening

### G.1 Full HTTP/SDK contract and Cogit compatibility

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| G-001 | Complete `/v1` resources for all canonical command/query families not delivered in earlier phases. | A-086, B-066, C-023, D-022, D-042, E-039, F-029 | Every resource listed in §24.2 is implemented or returns the specified installed-capability error. | §24.2 |
| G-002 | Publish contract fixtures for every required error class, idempotency behavior, status, time, and additive field. | G-001, A-083–A-085 | SDK JSON Schema, OpenAPI, server, and clients round-trip all fixtures. | §§24.1, 24.3, 33.1 |
| G-003 | Implement legacy `Context` as immutable request metadata without using it as durable context. | D-017, G-001 | Serialization remains compatible and no context item/manifest is synthesized silently. | §24.4 |
| G-004 | Implement legacy `Case` and `assignedAgentIds` projections from canonical case/participants. | B-012, B-017 | Projection is read-only and matches active coordinator/worker agent principals. | §24.4 |
| G-005 | Implement legacy `QueueItem` status/retry projection from work/current attempt/dispatch. | B-027–B-029 | Mapping including cancelled-as-dead structured error matches the canonical table. | §24.4 |
| G-006 | Retain exact legacy kernel routes through canonical commands/queries. | G-003–G-005 | Existing client fixtures pass and no route performs a second write. | §24.4 |
| G-007 | Map legacy logical `queue_name` to authorized internal routing. | B-043, G-006 | Caller cannot address a physical vendor queue. | §24.4 |
| G-008 | Implement hosted `/ai-org` compatibility facades for auth/shape translation only. | G-006 | Facade emits deprecation telemetry and performs one canonical write. | §24.4 |
| G-009 | Implement constrained legacy `check_batch`, `find_or_create`, `claim/release`, `complete`, and `set_status` helpers. | G-004–G-006 | Each helper obeys its documented read/idempotency/mode/completion/transition restriction. | §24.4 |
| G-010 | Publish support horizons, replacements, release notes, and deprecation telemetry for each compatibility field/route. | G-006, G-008 | Removal gate can prove supported clients no longer depend on the surface. | §24.4 |
| G-011 | Refuse to advertise old non-token queue clients as safe for concurrent workers. | G-006, B-030 | Compatibility metadata and runtime checks require token-capable SDK in shared mode. | §24.4 |
| G-012 | Run legacy contract tests for camelCase, cases, executions, read-only batch check, park, heartbeat, and stale attempt. | G-002–G-011 | Every §33.1 contract test passes. | §33.1 |

### G.2 Hosted identity, historical backfill, fan-out, and cutover

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| G-013 | Create `migration_cutovers` with tenant/resource family, source/target, authoritative writer, watermarks, checksum, event, rollback eligibility, and version. | A-031 | Routing authority is explicit and compare-and-set, not inferred from flags/deploy order. | §27.3 |
| G-014 | Implement hosted signed short-lived identity assertion verification and canonical principal mapping. | A-021, A-049 | AgentDb still performs tenant/object/case/policy authorization. | §§27.4, 28.4 |
| G-015 | Implement atomic source-outbox lifecycle synchronization with stable IDs and monotonically increasing revisions. | A-077, G-014 | Duplicate/older events cannot clear newer suspension/deletion. | §27.4 |
| G-016 | Implement explicit higher-revision hosted identity restore. | G-015, A-038 | Tombstoned identity cannot resurrect without all restore prerequisites. | §27.4 |
| G-017 | Build repeatable legacy case backfill with default workspace provisioning. | B-006, G-013 | Tenant/source natural key, bounded metadata, status, object/case, and workspace mapping are deterministic. | §27.2 |
| G-018 | Map justified processed agents to participants/task assignments. | G-017, B-012, B-020 | Mapping records provenance and does not invent unsupported ownership. | §27.2 |
| G-019 | Map reliable retry evidence to work/attempt records without inventing events. | G-017, B-027–B-029 | Imported records are explicitly historical and preserve timestamps/checksums. | §27.2 |
| G-020 | Import legacy execution/step evidence with completeness and exact known agent versions. | G-017, B-031, B-033–B-035 | Unknown provenance uses non-executable `legacy_unknown`; model/code/tool/policy versions are never guessed. | §27.2 |
| G-021 | Append one `case.imported` event per imported case with source revision/checksum. | G-017–G-020 | Rerun deduplicates and event history is not fabricated. | §27.2 |
| G-022 | Implement source/target count, natural-key, timestamp, external-ID, and hash reconciliation. | G-017–G-021 | Any deliberate divergence is reported before cutover. | §§27.2, 33.9 |
| G-023 | Implement read-only shadow comparison. | G-022 | Comparison never writes canonical resources and detects injected divergence. | §§24.4, 27.6 |
| G-024 | Implement AI Org as an execution-provider adapter using canonical work/attempt/action/idempotency identity. | B-048, D-025, G-013 | AI Org and `pg-boss` cannot independently retry one non-idempotent action. | §27.3 |
| G-025 | Map legacy schedules/fan-out items/parents/children/cursors/leases to canonical schedule/work/execution/evidence. | C-005, B-027, B-031, G-013 | Legacy cursor/lease fields remain migration evidence only. | §27.3 |
| G-026 | Implement stop-old-claimant-before-new-dispatch cutover ordering. | G-013, G-025 | Fault injection never produces two authoritative claimants. | §27.3 |
| G-027 | Implement tenant/resource-family compare-and-set writer cutover. | G-013, G-022, G-026 | Exactly one writer exists at every transition. | §§27.1, 27.3 |
| G-028 | Implement pre-semantic-cutover rollback and shadow rebuild. | G-027 | Routing can revert only while rollback eligibility remains true. | §27.6 |
| G-029 | Enforce post-semantic-cutover forward-fix/full-AgentDb-restore boundary. | G-027 | Multi-object/reopen/reconciliation/governance operations disable false legacy rollback. | §27.6 |
| G-030 | Execute contract-hardening, foundation, backfill/shadow, per-tenant cutover, module rollout, and legacy-writer retirement stages. | G-012–G-029 | Each stage has an explicit entry/exit record and rollback boundary. | §27.6 |

### G.3 Factory integration

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| G-031 | Define the Factory module/API mapping to generic AgentDb object, case, task, work, attempt, execution, event, action, context, policy, and evidence identities. | E-008, G-001 | Mapping contains no competing generic core or independently authored duplicate facts. | §27.5 |
| G-032 | Package the cohosted Factory repository/objective/sprint/run/session/branch/commit/merge/worktree/evaluator tables as a tenant module and link its resources to canonical case/task/execution identities. | G-031, E-010, B-002 | Tables install in the opaque tenant schema, links are attributable, and no canonical `factory` schema or duplicate business truth is created. | §27.5 |
| G-033 | Implement the separate Factory deployment through APIs and `resource_refs`, linking external resources to canonical case/task/execution identities. | G-031, A-057, B-002 | External Factory identities resolve stably and links are attributable without direct core DML or duplicate business truth. | §27.5 |
| G-034 | Verify both supported Factory integration profiles against the same canonical identity, event, policy, and evidence contracts. | G-032, G-033 | Cohosted module and API-peer profiles both pass the shared contract suite without a competing generic core. | §§27.5, 34 Phase G |
| G-035 | Add optional derived Factory repository retrieval and process-mining projections. | G-034, E-040, E-043 | When selected, vector/graph data is rebuildable and not canonical ownership/history; omission does not block the core release. | §§27.5, 30 |
| G-036 | Migrate any legacy `factory` schema as a source/compatibility surface with sole-writer cutover records. | G-032, G-013 | New cohosted install never creates a second canonical namespace. | §27.5 |

### G.4 Deployment profiles, operations, recovery, performance, and compliance

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| G-037 | Publish the complete versioned release bundle with images, migrations, pinned queue, contracts, deployment examples, commands, and test manifests. | G-001, G-030 | Release contains every §28.1 artifact and no mutable database directory. | §28.1 |
| G-038 | Add standalone, hosted shared, local single-tenant, and regulated dedicated deployment profiles with one semantic contract. | G-037 | Same contract suite passes in every profile; local/dedicated retain tenant columns/events/commands. | §28.4 |
| G-039 | Document and enforce that SQLite is only a disposable cache/test/export format. | G-038 | No production profile can select SQLite as AgentDb backend. | §28.4 |
| G-040 | Implement versioned classification/retention profile lifecycle commands, approval policy, and exact historical reference management over the Phase A profile tables. | A-094–A-098, D-006, E-001 | Profile revisions encode handling, residency, purpose, export, redaction, min/max retention, legal hold, erasure, envelope, and archive without rewriting referenced versions. | §22.8 |
| G-041 | Create `access_requests` and object-backed `temporary_grants`. | A-053, C-019 | Scope, purpose, duration, classification, approver, policy, use limits, expiry, and revocation are represented. | §22.5 |
| G-042 | Implement request, approve, issue, use-audit, expire, and revoke access commands with distinct capabilities. | G-041 | Requester cannot approve/issue its own grant and expiry fails immediately. | §§22.5, 23.8 |
| G-043 | Implement optional direct-SQL principal mapping to security-barrier views/functions. | G-040, A-068 | Login has no base table, queue, cross-tenant, protected DDL, or arbitrary security-definer access. | §22.6 |
| G-044 | Implement purpose/classification/object-scope parity tests between API and direct SQL. | G-043 | Tenant membership alone reveals nothing and both surfaces return the same authorized set. | §§22.6, 33.2 |
| G-045 | Implement encryption-in-transit, storage encryption, envelope-key recovery, secret redaction, and separately audited backup access. | D-001, G-040 | Security scan and runtime tests find no plaintext credential/token/PII/artifact-body leak. | §22.8 |
| G-046 | Define RPO, RTO, retention, integrity-anchor cadence, and compliance profiles. | G-040, D-049 | Each deployment profile has approved measurable values and explicit assurance reductions. | §§29.2, 29.3, 36.6–36.7 |
| G-047 | Implement PostgreSQL physical backup and point-in-time recovery automation. | G-037, G-045, G-046 | Backup artifacts are encrypted, authorized, and restorable to an isolated environment. | §29.2 |
| G-048 | Align object-store versioning/retention and encryption-key recovery with database backups. | D-007, G-047 | Restored artifact metadata resolves to exact verified object versions. | §29.2 |
| G-049 | Start restored installations in recovery/read-only mode with all dispatch/effects frozen. | G-047 | API/coordinator cannot publish, redrive, claim, or dispatch before authorized recovery completion. | §29.2 |
| G-050 | Reconcile in-flight actions, queue/dispatch, inbox/outbox, object-store hashes, streams, and anchors after restore. | G-049, D-035, B-065, D-050 | Ambiguous effects become `unknown`; no non-idempotent effect is blindly redriven. | §29.2 |
| G-051 | Implement authorized recovery-complete decision and controlled runtime unfreeze. | G-050, C-019 | Decision records remaining exceptions and only then enables dispatch. | §29.2 |
| G-052 | Implement independent retention schedules for events, artifacts, traces, raw ingestion, context, communications, idempotency, queue, and derived data. | G-040, D-051 | Legal hold overrides all eligible deletion and vendor queue retention never deletes business evidence. | §29.3 |
| G-053 | Benchmark tenant/case/queue/time access paths, command bounds, and large-body externalization. | G-038 | Published targets pass at expected scale without unbounded scans. | §§18.3, 32 NFR-005 |
| G-054 | Benchmark event/audit partitioning and implement it only when measured thresholds require it. | G-053, D-050 | Design preserves per-case/execution retrieval and chain verification. | §§29.3, 36.7 |
| G-055 | Implement metrics/traces for API, auth denial, queue, attempts, outbox/inbox, cases/waits, actions, context/artifacts, schema drift, security, backup, and anchors. | G-037 | Every category in §29.4 has a dashboard/query and redaction policy. | §29.4 |
| G-056 | Add operational alerts and SLOs for stale work, long waits, dead letters, action ambiguity, migration/catalog drift, RLS anomalies, backup/restore, and anchor verification. | G-055, G-046 | Injected failure triggers the expected alert without exposing secrets. | §§29.4, 32 NFR-011 |

### G.5 Final verification and release gate

| ID | Atomic task | Depends on | Acceptance check | Source |
| --- | --- | --- | --- | --- |
| G-057 | Run the full tenant/authorization negative matrix, including lifecycle, default workspace, grants, out-of-band write, disabled-or-enabled direct SQL, and multi-object event redaction. | A-091, G-042 | Every bullet in §33.2 passes; a disabled direct-SQL profile exposes no login, while an enabled profile must separately pass G-044. | §33.2 |
| G-058 | Run migration backfill, fan-out, independent-retry, shadow-divergence, and single-writer tests. | G-017–G-030 | Every migration assertion in §33.9 passes. | §33.9 |
| G-059 | Run backup/restore, dispatch-freeze, action reconciliation, readiness, and extension-manifest tests. | G-047–G-051, A-007, A-020 | Every operations assertion in §33.9 passes. | §33.9 |
| G-060 | Execute a canary-tenant cutover and observe the configured reconciliation window. | G-030, G-058 | No divergence, duplicate effect, foreign access, or unsupported rollback condition remains. | §34 Phase G |
| G-061 | Complete an independent least-privilege, RLS, security-definer, secret, classification, and separation-of-duty review. | G-057, G-045 | All critical/high findings are resolved or release is blocked. | §§22, 34 Phase G |
| G-062 | Complete an isolated restore drill against the canary release. | G-059, G-060 | RPO/RTO are met and dispatch resumes only after reconciliation decision. | §§29.2, 34 Phase G |
| G-063 | Verify all 48 functional requirements with trace links to tasks and automated tests. | G-062 | FR-001 through FR-048 each have at least one passing implementation and test reference. | §31 |
| G-064 | Verify all 12 nonfunctional requirements with measured or tested evidence. | G-062 | NFR-001 through NFR-012 each have a passing evidence link; assertions without evidence fail the gate. | §32 |
| G-065 | Audit the 21 resolved decisions against schema, code, contracts, deployment, and tests. | G-063, G-064 | No alternate identity, schema, queue, event, action, policy, telemetry, SDK, Factory, or isolation architecture exists. | §35 |
| G-066 | Audit all implementation-spike results and update canonical implementation defaults plus change log where required. | B-038, B-042, C-030, D-001, D-047, F-009, G-046, G-054, G-071 | Every spike has an accepted result; no result silently creates a parallel specification. | §36 |
| G-067 | Add automated architecture tests for every design prohibition. | G-065 | All nineteen prohibitions in §37 have a static, migration, permission, contract, or integration guard. | §37 |
| G-068 | Verify release change-control evidence for any normative change. | G-066 | Decision/rationale, schema/API/security/acceptance impact, compatibility, migration/recovery, and change-log entry all exist. | §38 |
| G-069 | Publish backup/restore/upgrade/verification runbooks, compatibility horizon, security profile, and release notes. | G-037–G-042, G-045–G-068 | A new operator can deploy, verify, upgrade, restore, reconcile, and diagnose without undocumented knowledge; optional direct-SQL material is included only when selected. | §§28–29, 38 |
| G-070 | Run the complete empty-install, upgrade, all-tests, canary, restore, performance, compliance, and operational-SLO release pipeline. | G-069 | Every phase gate remains green and the release bundle checksum is recorded. | §§33–34 |
| G-071 | Benchmark integrity-anchor cadence independently from event partitioning and record the selected per-stream/profile default. | D-050, G-046, G-053 | Measurements bound verification cost, recovery exposure, and write overhead; the chosen cadence preserves chain verification. | §36.7 |
| G-072 | Run and record the Phase G and final release gate. | G-034, G-057–G-071 | Canary tenant, reconciliation window, security review, restore drill, and operational SLOs pass. | §34 Phase G |

## Specification coverage index

| Canonical section | Primary task ranges |
| --- | --- |
| Document authority; §§1–4 purpose, principles, conceptual model | Global execution rules; A-001; G-065–G-068 |
| §5 architecture and ownership boundaries | A-001; A-008–A-011; A-017; A-082; B-067 |
| §6 physical data layout | A-015–A-017; A-032; F-008–F-010 |
| §7 tenant, organization, workspace, and identity | A-031–A-057 |
| §8 first-class object model | A-058–A-068; B-002–B-003 |
| §9 long-running cases | B-001–B-018; B-068–B-072 |
| §10 events and immutable traces | A-069–A-076; B-005; B-036; D-048–D-054 |
| §11 tasks, work, queue, and attempts | B-019–B-030; B-038–B-083 |
| §12 executions, sessions, steps, checkpoints, and resume | B-031–B-037; B-081; C-037–C-041 |
| §13 context, artifacts, and communications | C-022–C-023; D-001–D-022 |
| §14 waits, signals, attention, decisions, and handoffs | B-080; C-001–C-023; C-047 |
| §15 preferences, requirements, and policies | C-028–C-032 |
| §16 state machines | C-033–C-036 |
| §17 safe external actions | D-023–D-043; D-055 |
| §18 catalog, modules, and schema evolution | A-099–A-105; E-001–E-023; F-001–F-034 |
| §19 ingestion, analytics, evaluation, learning, and golden cases | D-044–D-047; E-024–E-050 |
| §20 canonical logical schema | A-012–F-008; final schema inventory audit G-INV-001 |
| §21 transactions, concurrency, and command invariants | A-022; A-079–A-082; B-005–B-065; C-024–C-027 |
| §22 security model | A-021–A-030; A-091; A-094–A-098; G-040–G-045; G-057; G-061 |
| §23 database command boundary | A-033–F-029; completion audit G-INV-001 |
| §24 HTTP and SDK contract | A-083–A-087; phase routes; G-001–G-012 |
| §25 queue and coordinator protocol | B-038–B-065 |
| §26 replay, rebuild, and historical analysis | D-020–D-021; D-058–D-062; E-033; G-067 |
| §27 compatibility and migration | G-013–G-036; G-058; G-060 |
| §28 packaging and deployment | A-006–A-020; G-037–G-039 |
| §29 operations | A-088–A-090; G-046–G-056; G-059–G-062 |
| §30 advanced optional capabilities | E-040–E-046 |
| §31 functional requirements | G-063 |
| §32 nonfunctional requirements | Global definition of done; G-064 |
| §33 verification and acceptance criteria | Phase verification tasks; G-057–G-059; G-070 |
| §34 seven-phase roadmap and first vertical implementation | All A–G ranges; B-077; A-106; B-083; C-048; D-064; E-051; F-034; G-072 |
| §§35–39 decisions, spikes, prohibitions, change control, and change log | D-047; G-054; G-065–G-071 |

## Deferred scheduling decisions

The following are intentionally not guessed in this master backlog:

- team size, ownership, and phase capacity;
- calendar dates and the number of two-week execution sprints per phase;
- the exact Node framework, package manager, policy engine, object store, migration runner, scratch mechanism, domain module, RPO/RTO, retention profile, partition threshold, and anchor cadence until their listed selection tasks complete;
- optional §30 capabilities to include in the first production release.

Before scheduling a phase, assign owners, estimate each task, respect dependencies, reserve 20% contingency, and split any task that the assigned agent cannot complete and verify independently.
