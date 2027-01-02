# Architecture and authority

[`agentdb-build-spec.md`](agentdb-build-spec.md) is the active implementation
authority. It controls current scope and delivery order.

The byte-pinned
[`Specification 1.1`](normative/agent.db%20--%20full%20spec.md) is background
and adjudicates product meaning only where the active build specification is
silent. It does not add undeclared release scope. Its origin and checksum remain
recorded in [`normative-manifest.json`](normative-manifest.json).

The [operations guide](operations.md) covers installation and recovery.
Use the [integration guide](integration.md) for workers, clients and messaging.
The former proposal inputs listed in the manifest are historical paths at
Git revision `4e1682bffa127cc87457de143de578b22cfd71f4`.

## Database roles

The [role matrix](db/role-matrix.json) defines the eleven roles. Check changes
with `pnpm check:roles` and compare the [core function inventory](db/core-function-inventory.txt)
against migration grants. Keep owner and deployment credentials out of services.

- `agentdb_owner`, `agentdb_extension_owner` and `agentdb_queue_owner` own
  separate database objects. Use `agentdb_migrator`, `agentdb_queue_migrator`
  and `agentdb_migration_executor` only within their assigned migration boundaries.
- `agentdb_health` checks readiness. Use `agentdb_api` and `agentdb_coordinator` for core work.
  Only `agentdb_queue_api` and `agentdb_queue_coordinator` bridge queue work. Authorize the tenant and queue before
  fetching a job. Queue schema privileges alone cannot isolate tenants.

## Job ownership

pg-boss owns delivery, retry scheduling and expiry. Core owns the business
operation, its immutable input and the fence that protects each attempt.
Use the [delivery contract](../packages/contracts/src/queue-delivery-contract.ts)
and run `node scripts/pgboss-capability-proof.mjs` to test transaction behavior.
Only the designated coordinator supervises queues and runs cron.

The real fetched pg-boss job ID is a UUID and is **not** the stable business key
or the old deterministic `queue_dispatches.job_id`. Persist it separately.
For 12.27.0, one delivery is `(queue name, job ID, retry_count)`. `retry_count`
starts at zero and increments on redelivery. A random attempt credential is
issued only after a successful fetch and stored as a hash with that exact tuple,
the authenticated worker, tenant, pool, and business target. Never accept a
client-selected tenant, queue, pool, job ID, or retry count as routing authority.

For every heartbeat, evidence/action write, completion, failure, cancellation,
or handoff, the server must validate the attempt credential, worker, and target;
lock the actual `pgboss.job` row on the same database transaction; compare its
`name`, `id`, `state`, and `retry_count` columns; and check the pg-boss
`started_on + expire_seconds` and optional `heartbeat_on + heartbeat_seconds`
deadlines with the database clock. Invoke the corresponding supported pg-boss
method with `{ db }` on that same connection and require `affected === 1`.
Recheck the original expiration and heartbeat deadlines immediately before the
mutator and again before commit; if business work consumed the remaining time,
roll back both the core write and queue mutation. A new `touch` must not make
an already expired old heartbeat valid retroactively. Keep the transaction
short, and never do external I/O while it is open.
For business mutations, call the narrow core SECURITY DEFINER function in the
same transaction. Expired, retried, cancelled, or completed deliveries fail
closed. The copied `leaseExpiresAt` value in current HTTP resources is advisory
only and cannot authorize a mutation. Never use `complete(...,
{ includeQueued:true })` for an ordinary worker acknowledgement.

The real-Postgres proof rejected an old delivery both after its deadline but
before supervision and after redelivery. It also demonstrated the hazard:
plain `pg-boss.touch(queue, oldJobId)` affected the **new** active delivery.
The installed package's native touch/complete/fail SQL checks only name, ID,
and active state; it has no delivery-generation compare-and-swap argument.
Therefore the guarded transaction is mandatory. An attempt token plus a copied
deadline alone is insufficient.

The transaction order is: (1) authenticate and select an authorized queue;
(2) `BEGIN` on one queue-role connection; (3) establish/verify core request
context; (4) lock the named `pgboss.job` row with `FOR UPDATE`; (5) validate
the exact columns above, tenant/pool/business target, and stored token hash;
(6) run the narrow core business command and recheck the original deadlines;
(7) call pg-boss with `{ db }` and require one affected row; (8) recheck the
original deadlines and `COMMIT`. On any mismatch or exception, roll back.
Admission uses the same connection: run the core admission command, call
`send(..., { db })`, save the returned real job ID next to the stable business
key, then commit. The real-Postgres test rejects stale touch, complete, fail,
and a protected business write before supervision and after redelivery.
It also makes a business write, crosses the pg-boss deadline while holding the
transaction, and proves the write rolls back without settling the job.
Separately, it lets a real 10-second heartbeat window lapse while the maximum
execution expiration remains in the future, then rejects stale operations
before and after pg-boss supervision/redelivery.

### HTTP and business outcomes

- The server selects an authorized queue from tenant, worker pool, deployment,
  and job kind **before** `fetch`. Do not fetch from a shared queue and discard
  a foreign job afterward. The fetched payload supplies only a bounded,
  concrete target ID; resolve and authorize it in core.
- Return `jobId`, `deliveryGeneration` (the fetched `retry_count`), stable
  `businessKey`, `attemptId`, and a one-time random attempt token in a claim.
  Keep the internal queue name and database credentials out of HTTP and SDK
  contracts. Existing execution-scoped artifact/action APIs remain usable after
  their attempt authority is rebound.
- `completed`: save the durable result and acknowledge that delivery.
  `retryable_failure`: call pg-boss fail and let its retry policy decide delay,
  budget, and terminal failure. A total of three attempts means `retryLimit:2`.
  `waiting` or `review_required`: save durable business state and complete the
  current job; the later event creates a successor. `cancelled`: persist business
  cancellation and cancel/complete the applicable queue job under the same
  authority. A queue acknowledgement is never proof of booking/payment.
- A successor uses a durable unique key `(tenantId, businessKey, transition,
transitionVersion)`, independent of pg-boss singleton windows or retention.
  State change and successor enqueue commit together. Redelivery checks the
  durable transition/effect before any external write. Unknown provider results
  create reconciliation work; a write is repeated only after read-back proves
  `not_applied`.
- pg-boss alone controls delivery eligibility, concurrency, heartbeat,
  expiration, retries, retry delay, and dead-letter routing. Historical dispatch
  and attempt rows may remain for audit or a rebuildable status projection.
  No old scheduler, lease expiry, replacement dispatch, or processing `retry_at`
  path may execute a job after cutover.

For an explicit final failure, the queue transaction projects `work.dead`, a
normalized retry-budget signal, case attention when applicable, and task
settlement before failing the pg-boss delivery. If pg-boss supervision itself
ends a delivery without another worker request, a fetched exclusive maintenance
job reads only terminal `pgboss.job.state='failed'` rows and applies the same
projection once. It does not inspect the old lease clock or enqueue a retry.
Parking a live fetched attempt requires its current checkpoint; without a
pending wait, it binds one successor in the same transaction and carries the
remaining queue attempt budget. Same-key settlement replay returns the prior
receipt without creating a second successor.

## Database modules

AgentDb installs reviewed first-party packages into one opaque tenant schema.
The package contains its ordered SQL migrations, strict export contracts,
resource catalog, settings, policy evaluators and evidence validators. Fresh
platform migrations and tenant initialization create no optional domain tables.
The platform owns identities, objects, events, artifacts, execution and fences.

### Approval and credentials

Only `agentdb_migrator` may run deployment and assume the existing NOLOGIN
`agentdb_owner`. API and coordinator pools never receive deployment credentials.
No new database role is introduced. Runtime roles cannot write registry rows,
ledger entries, module tables, settings or bindings directly, assume the owner,
or execute package DDL. Tenant functions are owner-owned SECURITY DEFINER with
`search_path=pg_catalog`, forced tenant RLS and explicit function grants; PUBLIC
has no schema, table or function access. Deployment validates the actual catalog.

The CLI reads its database URL only from
`AGENTDB_DEPLOYMENT_DATABASE_URL`. Also set `AGENTDB_DEPLOYMENT_PRINCIPAL_ID`
to the UUID of an existing, active `platform_admin`, selected by the trusted
release operator. The migrator credential authorizes the deployment caller to
select this audit actor; request JSON cannot select it. Every transaction calls
`core.begin_request` and rechecks existence, status and platform authority.
The TypeScript APIs accept the same UUID as `options.principalId` alongside
`timeoutMs`. There is no default identity and no automatic administrator creation.
Registry approval, policy attribution and audit use the validated request actor.

For an explicitly configured local test installation only,
`bootstrapLocalTestAdmin` creates `11111111-1111-4111-8111-111111111111` on an
empty principal directory. Select that UUID explicitly for local module setup;
it is never a production fallback. The helper does not revive or rebind identities.
Ordinary deployments must provision their administrator through their supported
identity administration process before invoking module setup. The application
operator is a separate tenant identity and does not receive platform authority.

Supply operator-approved immutable artifacts
separately through `AGENTDB_DEPLOYMENT_APPROVED_ARTIFACTS`, a JSON array of
`{moduleKey,artifactSha256}`. A request's declared hash does not approve a
publisher or artifact. The allowlist is an operator-controlled deployment input;
review and approve the SQL and package publisher before adding a digest. Keep
these environment values outside source control. CLI errors expose bounded codes,
never passwords, database URLs, SQL bodies or artifact contents.

### Deployment interface

Build the repository, then execute
`node scripts/module-deploy.mjs --operation initializeApplication|plan|apply|inspect`.
Optionally append `--lock-timeout-ms N` (1–60000; default 5000). The same
deadline covers global migration lock acquisition and, for apply, tenant lock
acquisition. Contention returns the stable `deployment_busy` code with
`retryable:true`; a later attempt can retry after the holder releases its lock.
The error also reports the configured `lockTimeoutMs`.
Pass one JSON request on stdin and read one JSON result on stdout. Database
credentials and approvals are environment values, never command arguments.

`initializeApplication` accepts `{applicationKey,mode,operatorPrincipalId}`,
with `mode` equal to `create` or `attach`. Attach additionally requires `tenantId`;
create optionally accepts `slug` and `displayName`. A populated database requires
explicit tenant selection. The durable application binding returns application,
tenant, workspace and operator IDs plus its binding revision; repeating the same
identity recovers the existing binding. Existing selected-tenant membership is
preserved. Cross-tenant or duplicate active operator membership fails closed.

`plan` and `apply` accept `{tenantId,bundlePath,approvedArtifactSha256}` with
optional `expectedRevision`. Binding an agent also requires `installationId` and
`requirements`, the complete SDK snake_case `database_packages` declarations.
Only exact declared public query/command references are granted. Private proof,
settings and policy helpers receive authority through protected platform dispatch.
`plan` returns exact tenant/package/hash, base revision, migration ledger and
pending migrations. `apply` also returns attempt ID, installed revision,
installation ID when supplied and whether the package was reused. `inspect`
accepts `{tenantId}` and returns installed identities, ledgers and immutable
versioned contracts. Core validates every returned identity before accepting it.

One exclusive session migration lock serializes `initializeApplication`, `plan`,
`inspect`, `apply` and core migration runs. Apply then takes a tenant session
lock; lock acquisition uses nonblocking attempts until the single deadline.
Both session locks are released and their connection is closed on failure and
success. The locks cover attempt persistence, DDL, result persistence and
recovery. Admission takes tenant-module locks before
installation dependency locks. The durable admission hold remains across the
committed attempt boundary. SQL and ledger entries commit atomically. Failure
records a separate bounded failed attempt and preserves the previous installed
version and data. A subsequent application reconciles an interrupted attempt
against the success ledger; no response-loss retry executes applied SQL twice.

### Artifact and contract format

Format version 1 uses bounded keys, exact stable semantic versions and relative
POSIX paths. The artifact digest is SHA256 over compact UTF-8 manifest JSON with
recursively sorted object keys, original array order, literal non-ASCII characters
and no trailing newline. Each referenced migration and file commits its raw byte
SHA256 in that manifest. The manifest is at most 256 KiB, each file 1 MiB, the
entire bundle 8 MiB and there are at most 128 unique safe paths. Symlinks, escaped
paths, missing files, changed bytes and unsupported assertions are rejected.

The supported assertion dialect is `type`, `properties`, `required`,
`additionalProperties:false`, `items`, `enum`, `minLength`, `maxLength`,
`minimum`, `maximum`, `minItems`, `maxItems` and `description`. A nullable union
has exactly one base type and null. Bounds must apply to the declared type,
be finite and consistent; depth, object fields, strings and arrays are bounded.
Unsupported composition, regex, executable code and arbitrary JSON Schema
keywords fail validation. TypeScript and SQL enforce the same dialect before
input, output, settings, policy or evidence is used.

#### Platform migration compatibility bounds

For legacy [format 1](contracts/database-module/v1/manifest.schema.json), check
the certified schema range against the installed migration ledger. Never widen
the range on an approved artifact. Publish a new version and digest after
testing. Use the platform contract below for format 2.

### Module platform contract

The module platform contract is the versioned list of `core` objects a module may
use: functions with their identity arguments and result types, and tables or views
with their columns and types. Version 1.0 was seeded from the SQL of the Invoice
module 1.6.4 and the two policy modules in `modules/`. The committed versions live
in [`platform-contract-data.ts`](../packages/module-kit/src/platform-contract-data.ts).

- **Published.** The [core migrations](../migrations/core) create the immutable
  history table `core.module_platform_contracts(major, minor, sha256)` and publish
  1.0. The digest is SHA-256 over the canonical JSON of the committed snapshot.
- **Changing a listed object.** A migration that adds to a listed object (a new
  overload, a new column) inserts the next `minor` in the same file; a change or a
  removal inserts the next `major` with `minor` 0. Add the matching snapshot after
  the previous one; never edit a published snapshot.
- **Verification.** Run the [contract tests](../tests/workspace/module-platform-contract.unit.test.ts)
  and compare the migrated catalog to the published snapshot before shipping a module.

#### Format v2

Format v2 is format v1 with one difference: `platform` is
`{ "contract": { "major": 1, "minor": 0 } }`, the contract version the module was
built and tested against. The [interchange schemas](contracts/database-module/v2)
describe it. For a format-2 bundle the deployment planner:

1. reads the latest row of `core.module_platform_contracts`; none means refusal;
2. requires the published `major` to equal the declared one and the published
   `minor` to be at least the declared one, else `platform compatibility`;
3. requires the published version and digest to match a snapshot shipped with the
   deployment code, else `platform contract unavailable`;
4. refuses the bundle when any migration names a `core` object outside that
   snapshot, else `platform contract object`. Comments are ignored; names inside
   string literals count, because dynamic SQL uses them.

A new `major` fails closed, as an exceeded range does for format v1. A core
migration that passes the contract test needs no module release: a format-2
module stays installable across it.

#### Building a format-2 module

1. Build the bundle as for format v1, with `"formatVersion": 2` and
   `"platform": {"contract": {"major": 1, "minor": 0}}` in place of `minSchema` and
   `maxSchema`.
2. Check that the migrations name only listed `core` objects, for example with
   `coreObjectReferences` and `platformContractObjectNames` from `@agentdb/module-kit`.
3. Publish it as a new immutable module version with its own artifact digest; keep
   every earlier artifact byte for byte, and add the new digest to the approved
   list.
4. `node scripts/module-contracts.mjs` writes the format-2 interchange schemas
   beside the generated contracts.

Versioned interchange schemas live in `docs/contracts/database-module/v1` and
`docs/contracts/database-module/v2`.
`node scripts/module-contracts.mjs BUNDLE_PATH EXACT_SHA256 OUTPUT_DIRECTORY`
verifies an offline artifact and emits its immutable catalog, OpenAPI document,
typed Python and TypeScript clients, and interchange schemas. Installed versions
store the same generated contract bundle. Package contracts remain distinct from
the stable generated platform transport client (`agentdb-client==0.2.7`, schema
181). Catalog list/get/create/actions resolve registered export keys and concrete
contracts, bounded pagination, projection, filters and sorting. No caller SQL or
unregistered fields are accepted.

Resource declarations are checked against the existing HTTP calling convention
before contract generation or installation. `catalog` is reserved. Get and action
exports require a string `objectId` accepting a 36-character UUID; the path injects
it, so callers cannot supply it in an action body. Get cannot require additional
inputs. Lists declare `limit` and optional `after`; `limit` accepts every page size
from 1 through `maxPageSize`, and `after` is a bounded string of at most 256
characters. Only these inputs and the declared `filters` and `sort` are forwarded.
An export cannot require optional cursor, filter or sort inputs.

Advertised filters use closed `{eq: value}` objects with the resource field's
schema. Sort accepts every advertised field and both `asc` and `desc`. List output
requires a bounded `items` array of objects whose field schemas agree with the
resource's projected fields. `select` is consumed by the facade and never reaches
the export. Resource list OpenAPI therefore describes item fields as optional:
projection can remove any unselected field, including identity. Direct export
clients retain the full result's original required fields. Correct incompatible
package declarations in a new approved package version; do not rewrite previously
approved bundle bytes.

### Execution, settings and proof authority

Exports use `(context jsonb,input jsonb) RETURNS jsonb`. They must call
`core.require_module_context` with their own export identity. Only a protected
transaction-local platform context is authoritative; forged JSON fails. Worker
dispatch verifies the authenticated queue attempt, token, generation, execution,
tenant, active installation and capability again before every call and replay.
Generic object-create/touch and event helpers validate the export's registered
resource and event types. Private validators/evaluators run under child contexts
with their own identities, so they cannot borrow a command's mutation authority.

Admission stores immutable package/version/hash/export identities, effective
settings and policy binding/version/evaluator snapshots. Old unfinished runs use
these retained versions after an additive upgrade. An upgrade rejects removal or
replacement of their exports or SQL function definitions. Worker readiness can
accept retained requirements for such runs; new admission requires the active
installed requirements. Dependency responses include the accepted agent version,
run and installation IDs and exact package pins.

Effective settings merge package defaults, tenant values, an explicitly adopted
legacy alias and installation overrides. Context includes the tenant, legacy and
installation source revisions. Modern writes validate the effective values and
previous values through registered validators under tenant-administrator
authority. Governance snapshots use the same merge and canonical values hash.
Admission rejects settings or policy drift; existing run pins never change.

Governed action identities remain protected across the tenant's installed and
retained package versions, including successful installation history. An agent
without a package requirement cannot bypass that protection, and an upgrade hold
does not suspend it. Failed or pending installations do not reserve actions.

Required policies resolve exact admitted binding and evaluator versions. Missing
coverage, absent bindings, evaluator errors, invalid output or missing decisions
deny the mutation. Evidence declarations name a private authoritative material
query and semantic validator. The query returns immutable artifact handles,
SHA256 and lengths. The API loads exact bounded UTF-8 bytes outside the database
transaction; a fresh fenced transaction checks the complete commitment set before
any validator runs. Extra, conflicting, missing or changed material is denied.
Validators consume registered purposes and exact text, never caller summaries.

Accepted denied commands commit immutable invocation context, coverage and a
bounded reason, then return HTTP403 with no business mutation. Successful command
receipts and domain writes commit together. Business worker request identity is
stable across retry attempts while HTTP idempotency is attempt scoped; replay
requires unchanged input, package pins and current authority.

Tenant command keys are scoped to tenant, principal, module and export. Replay
rechecks current authority and explicit request pins, then compares the canonical
request commitment and the receipt's exact module version, artifact SHA256, export
version and contract ID before current input validation or evidence loading.
Changed input returns typed `idempotency_conflict`; changed immutable pins return
typed `version_conflict`, both HTTP409. The original receipt and business effect
remain intact. A request accepted by an old input schema is never reinterpreted
as a current result after an upgrade. Material preparation applies the same checks
and returns `{materials:[],maxBytes:1048576}` for exact replay; actual command
dispatch returns the original business result. Choose a new key only for a new
intentional operation, never automatically to evade a replay conflict.

## Settings and policies

An installation owns a current settings pointer and immutable revisions in AgentDb.
Each admitted processing run pins one immutable settings/policy snapshot. A later
user update applies to subsequent discovery cycles and admissions; it does not
change a queued, running or awaiting-approval invoice.

### Tables and boundaries

| Table                                                  | Responsibility                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `core.agent_settings_contracts`                        | Trusted, migration-installed strict JSON value contracts           |
| `core.agent_settings`                                  | Current revision pointer per tenant, installation and settings key |
| `core.agent_settings_versions`                         | Immutable values, digest, authenticated actor and publication time |
| `core.policies`, `core.policy_versions`                | Stable tenant policy identity and immutable evaluator versions     |
| `core.policy_bindings`, `core.policy_binding_versions` | Current installation activation and immutable CAS history          |
| `core.governance_snapshots`                            | Atomically pinned settings and active policy versions              |
| `core.governance_run_snapshots`                        | Canonical processing-run snapshot binding                          |
| `core.policy_evaluations`                              | Exact input, facts, evidence and evaluator outcome commitments     |
| `core.governance_action_preparations`                  | Action input bound to the authorized run and snapshot              |

Tenant foreign keys, forced RLS and protected commands preserve existing AgentDb
identity boundaries. API/coordinator roles cannot mutate the tables directly.
Settings readers/writers need tenant-admin membership or an explicit
`agent.settings.read` / `agent.settings.write` grant whose scope contains the exact
`installationId`. The installation agent principal may read its own settings.
Worker snapshot and evaluation routes require the current canonical attempt;
approver reads require the existing `action.approve` capability.

### Invoice settings

The registered value contract is
[`invoice.processor.v1.schema.json`](../contracts/governance/invoice.processor.v1.schema.json).
It contains complete `discovery`, `matching.payables`, `matching.transactions` and
`financial` sections. Discovery includes polling cadence, boundary/generation,
mailbox filters and interpretation limits/model selection. Matching includes score,
margin, currencies, candidate limits, account expectations and interchangeable
transaction handling. Financial settings include accounting choices, limits and
approval identity. Monetary and score decimals are strings. Optional fields are
explicit JSON nulls, and unknown fields are rejected.

Deployment credentials, browser secrets and provider secret paths remain outside
this business settings contract. This first registered contract is invoice-specific;
additional specializations require their own trusted registered value contracts.

`poll_interval_seconds` ranges from 60 to 86400. Boundary changes must increment
`scan_generation` exactly once. Stable connection identities cannot change through
a settings update. Mailbox activation preserves the registered checkpoint key,
triage history, deduplication identity and attachment deliveries. A boundary change
waits until the scanner has no active claim or partially uploaded source, then
clears only paging progress and updates its start-boundary marker.

### Authorized changes and reads

1. `POST /v1/agent-settings/lookup` with `installationId` and `settingsKey` reads the
   current typed revision.
2. Change complete values and `POST /v1/agent-settings` with `installationId`,
   `settingsKey`, `schemaKey: "invoice.processor.v1"`, `expectedVersion` and `values`.
   Bootstrap uses version zero. A stale writer receives a version conflict.
3. `POST /v1/governance/snapshots` with `installationId`, `settingsKey` and
   `expectedSettingsVersion` pins a consistent revision plus current bindings.
4. Admit processing with that `governanceSnapshotId`; `configurationSha256` must
   equal the snapshot settings `contentSha256`. The guarded command atomically
   binds the actual run. The plain admission command cannot bypass installed governance.
5. The worker reads `/v1/worker/attempts/{attemptId}/governance-snapshot`; the
   separate approver reads `/v1/actions/{actionId}/governance-snapshot`. Legacy
   actions return explicit `{ "governed": false }` only when actually ungoverned.

Drain pending invoices before activating database governance for an existing
installation. An action associated with a governed installation but missing its
pinned snapshot fails closed; legacy financial actions are not grandfathered.

Every successful settings publication, policy publication/activation, snapshot
creation and run binding appends its event in the same database transaction.
Idempotent response-loss replay does not create extra versions or events.

### Policy execution and coverage

The trusted evaluator registry supports version one of:

- `invoice.financial_limits.v1`: positive amounts, pinned source/bookkeeping caps
  currencies and minimum/maximum source-to-bookkeeping ratios;
- `invoice.identity.v1`: pinned bank, organization, credential alias, browser alias,
  connection and mailbox identities;
- `invoice.match.v1`: an actual match, score threshold and ambiguity margin, or the
  specifically enabled interchangeable-transaction reason;
- `governance.required_evidence.v1`: finalized JSON input and evidence commitments.

Bootstrap installs the first three as required, active safeguards at
`financial.prepare`. Reserved safeguard identities cannot be replaced with weaker
evaluators or disabled. Their numerical settings are adapted through revisions.
Additional bindings may use the registered enforcement points `intake.classify`,
`invoice.match` and `financial.prepare`, with bounded operation applicability.

`POST /v1/worker/executions/{executionId}/governance/evaluations` takes generation,
enforcement point, finalized input/evidence artifact IDs and SHA-256 digests, plus
strict facts from
[`invoice.processing_facts.v1.schema.json`](../contracts/governance/invoice.processing_facts.v1.schema.json).
The API reads finalized artifact bytes, and the database independently verifies their SHA-256 commitments. It derives and checks facts against the actual processing result and plan, including source and extraction summaries, amounts, identities and matching decisions. The database evaluates every pinned binding at that point. Callers cannot submit
outcomes, skipped policies or executable evaluators. Operation exclusions and
read-only processing produce deterministic `not_applicable` outcomes. Changing
facts/evidence under an existing input commitment fails replay validation.

The coverage route at the same execution path reports missing, denied and unknown
binding IDs, along with each exact version and outcome. Governed financial action
preparation evaluates and enforces that pinned set itself. Missing or denied
requirements prevent action creation; preparation and later approval/dispatch
transitions verify the same action-input coverage. Existing provider, worker,
approver, queue and attempt authorization remains mandatory.

These database evaluators operate on typed facts proven to correspond to committed artifact bytes. A worker cannot lower an amount or change an identity through a parallel facts payload. Invoice extraction,
matching, artifact construction and provider-side validation remain separate
application responsibilities; the snapshot/commitment ties their results to the
same immutable run and action inputs.

## Module events

An approved format-2 module can opt a table into truncation rejection in a normal,
additive, hashed migration:

```sql
CREATE TRIGGER events_no_truncate
BEFORE TRUNCATE ON {{tenantSchema}}.events
FOR EACH STATEMENT EXECUTE FUNCTION core.reject_immutable_mutation();
```

Use a new migration ID and include its exact SHA-256 in `manifest.migrations`.
For an upgrade, retain the previous migration IDs, hashes and order, increase the
module version, and declare the installed version in `upgradeFrom`. Approve the
new artifact digest and use the normal `scripts/module-deploy.mjs` plan/apply
workflow. A fresh install applies the complete prefix; an upgrade applies only
the new suffix. Declare `platform: { "contract": { "major": 2, "minor": 1 } }` in the manifest.
Platform contract 2.1 adds `core.reject_immutable_mutation()` to the current ABI;
previously published contract digests are unchanged. Apply the corresponding
core migration before deploying. The deployment executable and module-kit build
must include this change.

This exception accepts only a whole `CREATE TRIGGER` statement with unquoted
identifiers, `BEFORE TRUNCATE`, `FOR EACH STATEMENT`, the literal
`{{tenantSchema}}` target qualifier, and the zero-argument platform function
shown above. Use identifiers of at most 63 ASCII characters, such as `events_no_truncate` and `events`.
Other schemas, functions, arguments, trigger variants and actual `TRUNCATE`
commands remain subject to the existing restrictions. It introduces no SQL body
or maintenance approval option. Existing row-level UPDATE/DELETE guards remain
necessary for append-only behavior; this statement adds truncation protection.

The target must be an existing module table in the deployment's tenant schema.
The normal post-migration catalog validation still requires table ownership by
`agentdb_owner`, forced tenant RLS, a tenant-first primary key, a tenant foreign
key, and no direct worker write grants. The schema is shared by approved modules
for that tenant; this is the existing approved first-party artifact trust boundary,
not per-module database ownership or a sandbox for hostile SQL.

With the trigger enabled, an ordinary owner `TRUNCATE` fails with SQLSTATE
`55000` and workers remain denied by privileges (`42501`). RLS alone does not
protect against TRUNCATE. INSERT and permitted changes to other tables continue
to work. The table owner can deliberately disable/drop its trigger or drop the
table; a superuser can do these things and bypass ordinary controls. This guard
prevents accidental truncation with the trigger enabled, not a malicious owner
or administrator. A superuser still fires an enabled trigger by default but can
bypass it with `session_replication_role=replica`. Tenant offboarding continues through the supported purge path.

The schema-surface advance and regenerated release/client artifacts ship together.
Existing format-2 packages declaring module platform contract 2.0 remain accepted
by the additive 2.1 publication; their migration prefixes, artifact approvals and
export signatures do not change. Generated HTTP operations and client methods
are unchanged; only the advertised schema-surface literals and associated hashes
advance. Release/claim compatibility still requires a matching release cohort;
this does not make old and new exact schema-surface claims interchangeable.

## Release security

This document records explicit release security decisions, deferred migration
items, and defense-in-depth scope boundaries for `agent.db`.

### Deferred Core Migration Items (v0.2.2)

Schema version `20261231000100` (`20261231000100__claim_hot_path`) changes only
the claim and run-admission hot path (performance; no new authority). Schema
version `20261231000200` (`20261231000200__lease_sweep_busy_queue_row`) changes
only `core.sweep_expired_leases` (durability; no new authority). Schema version
`20270102000100` (`20270102000100__run_cancel_settles_waits`) changes only
`core.cmd_cancel_run`, which now also cancels the run's waiting waits, and the
wait version bump in `core.sweep_due_timer_waits` (durability; no new
authority). Schema version `20270102000200`
(`20270102000200__run_cancel_lock_order`) changes only the lock order of
`core.cmd_cancel_run` (durability; no new authority). Schema version
`20270102000300` (`20270102000300__cancel_run_pg_temp_search_path`) changes only
the `search_path` of `core.cmd_cancel_run` (hardening; no new authority). Schema version
`20270102000400` (`20270102000400__payload_key_single_active`) adds only a partial unique
index allowing one active payload-signing key per principal, after revoking any surplus
(integrity; no new authority). The following
two database hardening items remain deferred to the next planned core migration
cohort:

#### M1 — `agentdb.scope = 'platform'` session GUC (`core.tenant_visible`)

- **Status:** Deferred to the next planned core migration cohort.
- **Context:** `core.tenant_visible(uuid)` honors the session-level PostgreSQL
  GUC `agentdb.scope = 'platform'` (used by operator/maintenance flows such as
  tenant purge).
- **Mitigation boundary:** Only database roles permitted to execute arbitrary
  SQL can execute `SET [LOCAL] agentdb.scope = 'platform'`. Runtime roles do not
  receive arbitrary SQL execution; `core.module_dispatch` restricts module
  runtime execution to approved first-party modules deployed through the
  verified module control plane.

#### ADB-04 — `BEFORE TRUNCATE` triggers on `core.*` tables

- **Status:** Deferred to the next planned core migration cohort.
- **Context:** Packaged tenant event tables support `BEFORE TRUNCATE` triggers
  via `core.reject_immutable_mutation()` (`docs/normative-index.md#module-events`),
  while `core.*` tables do not yet carry `BEFORE TRUNCATE` triggers.
- **Mitigation boundary:** Runtime application and worker roles do not hold
  `TRUNCATE` privilege on `core.*` tables; any `TRUNCATE` attempt by a runtime
  role fails immediately with PostgreSQL SQLSTATE `42501` (`permission denied`).

### Static Hook-Gate Guardrail Boundary (L-a)

The compiled Python hook gate produced by `@agentdb/hook-compiler` performs
static path, SQL, and shell command scanning before tool invocation. Static
shell command scanning is a **defense-in-depth guardrail** against accidental
policy violations and common bypasses (path traversal, wrapper commands,
alternate IP encodings, archive/VCS writes, and unresolvable network tools). It
is **not** a substitute for OS, container, or network sandboxing against
arbitrary shell obfuscation (for example backslash-escaped binaries such as
`c\url`, command substitution such as `$(echo ...)`, or runtime variable
indirection). See [`packages/hook-compiler/README.md`](../packages/hook-compiler/README.md)
for details.
