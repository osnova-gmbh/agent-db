# Optional database modules

AgentDb installs reviewed first-party packages into one opaque tenant schema.
The package contains its ordered SQL migrations, strict export contracts,
resource catalog, settings, policy evaluators and evidence validators. Fresh
platform migrations and tenant initialization create no optional domain tables.
The platform owns identities, objects, events, artifacts, execution and fences.

## Approval and credentials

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

## Deployment interface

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

## Artifact and contract format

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

### Platform migration compatibility bounds

Format v1 requires both `platform.minSchema` and `platform.maxSchema`: an
inclusive range of **physical core migration sequence heads** certified by the
package publisher. The [manifest parser](../../packages/module-kit/src/manifest.ts)
requires integer bounds from 168 through 999999 and rejects an inverted range;
the [interchange schema](../contracts/database-module/v1/manifest.schema.json)
requires the same two fields. There is no omitted or automatic upper bound.

The [deployment planner](../../packages/deployment/src/modules/install.ts) reads
`SELECT max(sequence) AS head FROM core.schema_migrations` and rejects a head
outside that range. This corresponds to the physical migration identity in
[build specification §9.1](../agentdb-build-spec.md#91-migrations), which describes
schema as the "highest applied core migration and aggregate checksum".

Do not substitute a client version, package/export SemVer, or an older advertised
schema marker for this ledger value. Current additive migrations can preserve the
advertised `000194__managed_decision_recovery` compatibility anchor; see
[migration 202](../../migrations/core/000202__runtime_journal_artifact_reads.sql).
That marker is not the physical head used by module installation. Comparing a
module to 194 would incorrectly reject the legitimate `minSchema: 200` declaration
in the [queue module fixture](../../tests/workspace/invoice-queue-bundle.helpers.ts),
even after its required migrations are installed. Conversely, a later advertised
marker does not prove that a particular database has applied the required DDL.

A finite upper bound deliberately fails closed after its certified range. Merely
setting 999999 is an explicit broad compatibility claim, not evidence that future
migrations preserve the package's dependencies. Certify only inspected and tested
heads. Publish a new immutable module version and artifact digest when widening
the range; preserve previously approved bytes and installation history. The
[settings tests](../../tests/workspace/governance-settings.postgres.test.ts)
intentionally install the immutable `maxSchema: 199` cohort on its historical
fixture, then separately verify forward-upgrade behavior.

Format v1 stays exactly as described above, so approved format-1 artifacts and
their installation history keep their meaning. New modules use format v2.

## Module platform contract

The module platform contract is the versioned list of `core` objects a module may
use: functions with their identity arguments and result types, and tables or views
with their columns and types. Version 1.0 was seeded from the SQL of the Invoice
module 1.6.4 and the two policy modules in `modules/`. The committed versions live
in [`platform-contract-data.ts`](../../packages/module-kit/src/platform-contract-data.ts).

- **Published.** Migration `000230__module_platform_contract` creates the immutable
  history table `core.module_platform_contracts(major, minor, sha256)` and publishes
  1.0. The digest is SHA-256 over the canonical JSON of the committed snapshot.
- **Changing a listed object.** A migration that adds to a listed object (a new
  overload, a new column) inserts the next `minor` in the same file; a change or a
  removal inserts the next `major` with `minor` 0. Add the matching snapshot after
  the previous one; never edit a published snapshot.
- **Verified.** [The PostgreSQL contract test](../../tests/workspace/module-platform-contract.postgres.test.ts)
  migrates a fresh database and compares the catalog with the latest snapshot. Any
  unrecorded difference fails, every published row must match its snapshot's
  digest, and within one `major` every earlier function and column must still be
  present unchanged. So "this migration does not concern modules" is a test
  result. To seed a new snapshot, run that test with
  `AGENTDB_PLATFORM_CONTRACT_SEED` (comma-separated object names) and
  `AGENTDB_PLATFORM_CONTRACT_OUT` (output file).

### Format v2

Format v2 is format v1 with one difference: `platform` is
`{ "contract": { "major": 1, "minor": 0 } }`, the contract version the module was
built and tested against. The [interchange schemas](../contracts/database-module/v2)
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

### Building a format-2 module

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

## Execution, settings and proof authority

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

## Generated client type checks

Package clients preserve supported string, integer, boolean and null enums as
TypeScript literal unions and Python `Literal` types, including nested records,
arrays and optional fields. Enum values incompatible with the declared type or
bounds are excluded. Python has no floating-point literal type; `number` enums
remain `float` with exact membership enforced by the export schema at runtime
(a JSON number enum of 1 also accepts 1.0). Integer enums use integer literals.
Length, arithmetic and other value constraints also remain runtime responsibilities.

Python's generic transport accepts `Mapping[str, object]` and returns `object`;
the generated export functions provide the concrete input and output types. Raw
transport data does not expose an `Any` escape to application callers. These static
records do not replace server validation or package-owned semantic validators.

The unit gate compiles actual generated TypeScript and Python consumers with
TypeScript and pinned Pyright, accepts valid calls, and requires invalid enum
calls to fail. This checks consumer behavior, not just generated text snapshots.

## Historical adoption and validation

Publication or application evidence for historical migrations was incomplete, so
all files through 167 are preserved byte-for-byte. Migration168 records an
immutable compatibility version and marks only tenants with actual historical
invoice tables as adopted. Its compatibility metadata preserves historical
governed action reservations until the approved package supplies its hooks.
The approved package explicitly recognizes compatible
historical settings/facts aliases without replacing their rows. Its semantic
validators preserve legacy regex and uniqueness checks. Package migrations adopt
existing object IDs, revisions, observations and bookings; rollback never drops
tenant business tables. Migrations176 and178 remove eager domain installation and
revoke historical command/query bypass grants.

Regression fixtures use newly created isolated databases and fake local artifact
storage. The immutable test-only invoice artifact records its Library source
commit and digest. Tests cover fresh/no-module tenants, separate resources and
tenants, response loss, failed SQL, concurrent upgrades, denied receipts, proof
commitments, policy decisions, borrowed authority and genuine historical
adoption. Development fixture repairs are not release checksum evidence; only a
fresh migration prefix and catalog verification establish that gate.
