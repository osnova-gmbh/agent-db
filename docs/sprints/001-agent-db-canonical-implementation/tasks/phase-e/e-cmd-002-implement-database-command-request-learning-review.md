---
id: E-CMD-002
phase: E
stage: 6
executionPhase: E
kind: command-leaf
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-019
  - E-035
  - E-053
unlocks:
  - F-034
parent: E-036
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-CMD-002: Implement database command `request_learning_review`

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** Database command boundary: §23.8  
**Kind:** `command-leaf`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`C-019`](../phase-c/c-019-implement-record-decision-and-supersession.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-036`](e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§19.4, 23.8; §19; §23.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`E-036`](e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md)

## Capability-profile boundary

This is optional `learning` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Implement database command `request_learning_review`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2086: ## 19. Ingestion, staging, analytics, evaluation, and learning
> L2087:
> L2088: ### 19.1 Ingestion
> L2089:
> L2090: Raw external data must be accepted without pretending it already satisfies the
> L2091: canonical business schema.
> L2092:
> L2093: `ingestion_sources`, `import_batches`, and `import_records` record:
> L2094:
> L2095: - source identity, schema/version, and authorization;
> L2096: - batch ID, checksum, time range, status, and idempotency key;
> L2097: - immutable raw-record artifact or bounded payload;
> L2098: - source natural key and source event ID;
> L2099: - validation/transformation result;
> L2100: - canonical object/event mappings;
> L2101: - rejection/quarantine reason and signals;
> L2102: - counts and reconciliation totals.
> L2103:
> L2104: Workflow:
> L2105:
> L2106: 1. record batch intent;
> L2107: 2. persist raw evidence;
> L2108: 3. validate and normalize;
> L2109: 4. resolve natural identity;
> L2110: 5. create or update typed domain objects through commands;
> L2111: 6. append events and provenance;
> L2112: 7. reconcile source, accepted, rejected, and duplicate counts;
> L2113: 8. retain or expire raw material by policy.
> L2114:
> L2115: Malformed data is quarantined, not silently coerced. Large files remain in
> L2116: object storage. Ingestion is idempotent.
> L2117:
> L2118: ### 19.2 Derived analytics
> L2119:
> L2120: Transactional schemas remain normalized and authoritative. Derived schemas may
> L2121: contain:
> L2122:
> L2123: - process-mining projections;
> L2124: - case, task, agent, action, and evaluation metrics;
> L2125: - materialized views and feature datasets;
> L2126: - full-text or vector indexes;
> L2127: - quality and anomaly summaries.
> L2128:
> L2129: Derived data:
> L2130:
> L2131: - carries source version/watermark and build lineage;
> L2132: - is rebuildable from canonical data and evidence;
> L2133: - cannot write transactional truth;
> L2134: - is clearly marked stale when refresh fails;
> L2135: - follows tenant, classification, retention, and export policy.
> L2136:
> L2137: Graph or search systems are optional projections. PostgreSQL remains the
> L2138: canonical identity and integrity system.
> L2139:
> L2140: ### 19.3 Evaluations
> L2141:
> L2142: `evaluations` is an evidence object containing:
> L2143:
> L2144: - target object/case/task/execution/action/artifact and exact version;
> L2145: - evaluation type and versioned evaluator;
> L2146: - deterministic and/or model-based method;
> L2147: - criteria, scores, verdict, and confidence;
> L2148: - evidence artifact links;
> L2149: - evaluator agent/model/policy versions;
> L2150: - status, finalization, supersession, and timestamps.
> L2151:
> L2152: Evaluation levels include component, task, workflow, and complete case. Case
> L2153: evaluation is the production outcome measure; a correct model response does not
> L2154: prove that the complete case succeeded.
> L2155:
> L2156: Finalized evaluations are immutable. A reevaluation creates a new record and
> L2157: links the prior version.
> L2158:
> L2159: ### 19.4 Learnings
> L2160:
> L2161: `learnings` stores reviewable improvement proposals derived from repeated
> L2162: evidence:
> L2163:
> L2164: - scope and affected object/case/task/tool/agent/policy/module types;
> L2165: - hypothesis and supporting evaluations/events;
> L2166: - confidence, expected benefit, and risk;
> L2167: - proposed preference, policy, tool, prompt, schema, or process change;
> L2168: - validation plan and golden-case set;
> L2169: - status: `proposed`, `review_required`, `accepted`, `rejected`, `superseded`,
> L2170: `experimenting`, `experiment_failed`, `rollout_pending`, `rolling_out`,
> L2171: `rollout_paused`, `rollout_failed`, or `rolled_out`.
> L2172:
> L2173: Review moves a proposal to `review_required`; an authorized decision accepts,
> L2174: rejects, or supersedes it. Allowed post-acceptance transitions are:
> L2175:
> L2176: - `accepted → experimenting | rollout_pending`;
> L2177: - `experimenting → rollout_pending | experiment_failed`;
> L2178: - `experiment_failed → review_required | rejected | superseded`;
> L2179: - `rollout_pending → rolling_out`;
> L2180: - `rolling_out → rollout_paused | rollout_failed | rolled_out`;
> L2181: - `rollout_paused → rolling_out | rollout_failed`;
> L2182: - `rollout_failed → review_required | superseded`.
> L2183:
> L2184: Only a successful governed experiment/validation may reach `rollout_pending`
> L2185: where policy requires one. Every failed experiment/rollout records an evaluation
> L2186: and signal; it cannot silently mark success.
> L2187:
> L2188: A learning never silently changes production behavior. Accepted learnings create
> L2189: separate versioned changes through the appropriate policy, agent-version,
> L2190: module, or schema-governance workflow.
> L2191:
> L2192: Learning lifecycle changes emit namespaced signals/events:
> L2193:
> L2194: - `learning.proposed`, `learning.review_required`, and
> L2195: `learning.experiment_requested`;
> L2196: - `learning.accepted`, `learning.rejected`, and `learning.superseded`;
> L2197: - `learning.experiment_started`, `learning.experiment_completed`, and
> L2198: `learning.experiment_failed`;
> L2199: - `learning.rollout_ready`, `learning.rollout_started`,
> L2200: `learning.rollout_paused`, `learning.rollout_resumed`,
> L2201: `learning.rollout_failed`, and `learning.rollout_completed`.
> L2202:
> L2203: Each carries the learning ID, source evaluation set, affected versioned
> L2204: resources, and correlation/causation IDs. A resulting
> L2205: proposal/experiment/rollout ID is required only for a transition that creates or
> L2206: targets one. Duplicate delivery is idempotent. These signals route governed
> L2207: follow-up; they do not directly mutate prompts, tools, policies, schemas, or
> L2208: modules.
> L2209:
> L2210: ### 19.5 Golden cases
> L2211:
> L2212: Golden case datasets include initial state, inbound events, documents, expected
> L2213: tasks and decisions, failures, actions, communications, and final outcomes.
> L2214: They are used to compare agent, model, tool, policy, state-machine, and schema
> L2215: versions end to end.
> L2216:
> L2810: ### 23.8 Governance
> L2811:
> L2812: - `submit_schema_change`, `submit_schema_revision`;
> L2813: - `record_schema_validation`;
> L2814: - `approve_schema_revision`;
> L2815: - coordinator/executor-only migration and catalog-refresh commands;
> L2816: - `record_evaluation`, `propose_learning`, `request_learning_review`,
> L2817: `accept_learning`, `reject_learning`, `supersede_learning`,
> L2818: `start_learning_experiment`, `complete_learning_experiment`,
> L2819: `start_learning_rollout`,
> L2820: `pause_learning_rollout`, `resume_learning_rollout`,
> L2821: `complete_learning_rollout`;
> L2822: - `request_access`, `approve_access`, `issue_temporary_grant`,
> L2823: `revoke_temporary_grant`;
> L2824: - `install_module`, `upgrade_module`, `disable_module`.
> L2825:
> L2826: Every lifecycle command requires expected version where applicable, idempotency,
> L2827: authorization/policy evaluation, immutable event emission, and atomic
> L2828: outbox/timer writes. Corresponding queries apply the same effective-access
> L2829: policy as commands.
> L2830:

## Scope

### In scope

- Implement database command `request_learning_review`.
- The focused validation needed to prove: `request_learning_review` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§19.4, 23.8; §19; §23.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `request_learning_review`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `request_learning_review` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

## Capability-profile contract

This is positive optional work for the signed `learning` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `learning` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
