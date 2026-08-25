# AgentDb Canonical Specification

**Status:** Canonical specification
**Version:** 1.1
**Last consolidated:** 2026-08-25

## Document authority

This file is the sole semantic authority for AgentDb. It consolidates the
current Proposal 012 provenance in this repository, including
`docs/proposals/012-agent-db.md` and the former `01`-`07` split
documents. Those documents are historical implementation input; they are not a
second normative model and do not override this file.

Released immutable migrations, generated schema snapshots, committed OpenAPI,
and SDK contract fixtures are executable subordinate contracts. They govern
exact physical and wire shape only within the meaning and invariants defined
here. Any disagreement among this specification, migrations, generated
contracts, SDK fixtures, or security/migration tests is release-blocking; no
artifact silently overrides another.

Future architectural changes must update this document in place and add an entry
to its change log. They must not create another competing AgentDb specification.
Implementation notes may live elsewhere, but every normative data model,
invariant, lifecycle, authority rule, and boundary belongs here.

## 1. Purpose

AgentDb is a durable coordination, business-object, context, evidence, and
governance platform for autonomous and semi-autonomous agents.

It provides:

1. durable business objects and long-running cases;
2. current state separated from immutable historical truth;
3. publishable agent definitions, immutable versions, tenant installations,
   deployments, shared pools, and pool-worker identities;
4. durable asynchronous runs with principal-scoped access and atomic admission
   reservations;
5. multi-agent tasks, work dispatch, fenced attempts, and executions;
6. ordered events and immutable, attributable traces;
7. context reconstruction without treating prompts as storage;
8. deterministic constraints, policies, permissions, and transition guards;
9. safe external actions using intent-before-effect and reconciliation;
10. tenant isolation, organizational scopes, and shared tenant business schemas;
11. controlled schema evolution and an agent-readable semantic catalog;
12. ingestion, evaluation, learning, and derived analytics without corrupting
    transactional truth.

AgentDb is not:

- an LLM;
- an agent loop;
- a prompt framework;
- a general workflow programming language;
- a replacement for Cogit SaaS identity, billing, or product UI;
- a browser-facing public gateway or marketplace;
- a replacement for tenant-specific relational business schemas;
- a queue implementation written from scratch;
- a generic EAV database;
- a store for hidden model chain-of-thought.

### 1.1 Platform functions

AgentDb has four inseparable platform functions:

1. **Context store** — reconstructs bounded, authorized state, evidence,
   instructions, preferences, and references.
2. **Execution ledger** — records immutable, ordered, attributable execution and
   business history.
3. **Signal emitter and judge** — converts constraints, policies, permissions,
   validations, provider outcomes, and database results into deterministic
   feedback.
4. **Controlled workspace** — stores typed tenant business models and supports
   governed extension without exposing protected structures.

The recurring harness loop is:

```text
observe/ingest → resolve objects and case → read current truth
→ plan/propose → authorize/validate → commit state + events
→ dispatch bounded work/actions → evaluate → wait/resume/adapt
```

Models operate inside this loop. They do not own its lifecycle, authorization,
or durable truth.

## 2. Normative language

The words **must**, **must not**, **required**, **shall**, and **shall not** are
normative requirements. **Should** is a strong default that may be changed only
through a recorded architectural decision. **May** is optional.

## 3. Governing principles

1. A tenant owns its data. Agents receive capabilities over that data.
2. A tenant is an isolation boundary; an organization is a business structure.
   They are not synonyms.
3. Important business and control entities are first-class objects. Not every
   database row is an object.
4. Every case is a first-class business object.
5. Every run is a first-class control object and may be case-less or case-linked.
6. A case outlives every task, run, queue job, attempt, execution, session, agent
   version, and deployment involved in it.
7. A task is an objective; a run is a submitted orchestration; a work item is
   dispatchable work; a queue job is transport; an attempt is one fenced effort;
   an execution is one agent run. These identities must never be collapsed.
8. Events are the immutable historical fact backbone. Typed rows and projections
   are the authoritative current operational state. Every accepted governed
   mutation commits both atomically.
9. A projection is replayable only where its object type declares a
   deterministic reducer and the required source evidence exists.
10. Historical events, trace evidence, decisions, and published artifacts are
   append-only. Corrections are new facts.
11. External effects require a durable intent before dispatch.
12. The model may propose. Deterministic code and policies authorize, constrain,
    validate, and commit.
13. PostgreSQL enforces integrity and isolation. The API establishes
    authenticated request context and invokes narrow commands.
14. JSONB is for bounded, schema-validated extension data. It must not replace
    identity, ownership, status, ordering, relationships, or important typed
    domain tables.
15. Large payloads belong in object storage. PostgreSQL stores metadata,
    integrity hashes, and durable references.
16. Historical replay must never repeat an external side effect.
17. Vendor schemas and telemetry backends are implementation details, not
    AgentDb contracts.
18. Hosted and standalone deployments expose the same versioned API semantics.
19. Runtime agents never own protected schemas and never receive unrestricted
    DDL.
20. Security, business authorization, admission, and budget enforcement fail
    closed.

### 3.1 Enforcement precedence

Use the simplest deterministic enforcement layer capable of expressing the
rule:

1. SQL data type and domain;
2. `NOT NULL`, `CHECK`, `UNIQUE`, exclusion, and foreign-key constraint;
3. grants and forced RLS;
4. versioned policy, capability, and state-transition command;
5. narrow defensive trigger;
6. API validation and orchestration;
7. context instruction or preference.

A higher-numbered layer cannot weaken a lower-numbered invariant. Prompt text is
never a substitute for a type, constraint, permission, transition guard, or
policy.

## 4. Conceptual model

```text
Platform
├─ publishers
│  └─ agent definitions
│     └─ immutable agent versions
├─ shared deployment pools
│  └─ pool worker identities
├─ platform event/audit scope
└─ signed release and module catalogs

Tenant
├─ organizations, workspaces, principals, memberships, and teams
├─ agent installations
│  └─ installation-bound deployments routed to compatible pools
├─ first-class objects
│  ├─ business objects: cases and typed tenant-domain objects
│  ├─ control objects: runs, tasks, work items, actions, waits, decisions, ...
│  ├─ runtime objects: attempts and executions
│  └─ evidence objects: artifacts and evaluations
├─ immutable events
│  ├─ object attribution
│  ├─ case, run, and execution stream positions
│  ├─ tenant audit stream positions
│  └─ correlation and causation
├─ run access grants, entitlement snapshots, usage and occupancy reservations
├─ policies, preferences, state machines, context, evidence, and signals
├─ inbox, intake, outbox, schedules, timers, and queue dispatches
└─ one governed tenant-domain schema
```

### 4.1 Identity and lifetime

| Entity | Typical lifetime | Meaning |
| --- | --- | --- |
| Publisher | Years | Governed platform publication authority and stable namespace |
| Agent definition | Years | Stable publishable identity keyed by publisher and stable key |
| Agent version | Permanent by policy | Immutable executable and manifest identity |
| Agent installation | Months to years | Tenant binding, selected version, configuration, and agent principal |
| Agent deployment | Minutes to years | Installation endpoint/policy binding to compatible capacity |
| Deployment pool | Months to years | Shared platform compute pinned to one definition/version |
| Tenant | Years | Security, retention, and data-ownership boundary |
| Organization | Years | Legal or operational business structure inside a tenant |
| Workspace | Months to years | Collaboration and domain scope inside a tenant |
| Business object | Months to years | Event-addressable business identity |
| Case | Days to years | Business lifecycle and user-facing continuity |
| Run | Seconds to months | Submitted top-level or child orchestration and caller-facing async identity |
| Run access grant | Bounded | Principal-scoped run permission with revocation and audit |
| Reservation | Seconds to billing window | Atomic usage, occupancy, or model-call budget commitment |
| Task | Hours to months | Durable objective or obligation within a case |
| Work item | Seconds to days | Dispatchable unit eligible for attempts |
| Queue dispatch | Seconds to days | Mapping to vendor transport |
| Work attempt | Seconds to hours | One claim with fencing and settlement |
| Execution | Seconds to hours | One agent-loop run |
| Session | Variable | Conversational continuity, never canonical business truth |
| Action | Variable | Intended external effect and reconciliation |
| Event | Permanent by policy | Immutable accepted fact |
| Artifact | Policy-dependent | Immutable evidence or content version |

## 5. System architecture

```mermaid
flowchart TB
    User[Users and external systems]
    Gateway[Hosted/public gateway and product UI]
    Control[External identity and billing control plane]
    Runtime[Cogit Runtime or pool worker]
    SDK[Cogit Agent SDK / generated clients]
    API[AgentDb API]
    Coord[AgentDb coordinator]
    Core[(core)]
    Domain[(tenant_t_<opaque>)]
    Queue[(pgboss)]
    Store[(object storage)]
    Telemetry[OpenTelemetry / Phoenix]

    User --> Gateway
    User --> API
    Gateway --> API
    Control --> API
    Runtime --> SDK
    SDK --> API
    API --> Core
    API --> Domain
    API --> Queue
    Coord --> Core
    Coord --> Queue
    API --> Store
    Coord --> Store
    Runtime --> Telemetry
```

### 5.1 PostgreSQL owns

- canonical IDs and relationships;
- tenant, organization, workspace, principal, publisher, definition, version,
  installation, deployment, pool, object, case, run, task, work, execution,
  event, action, context, and evidence records;
- accepted operational configuration, revisioned entitlement snapshots, atomic
  admission/budget/occupancy reservations, and append-only usage evidence;
- current projections and immutable versions;
- uniqueness, referential integrity, state-transition checks, and optimistic
  concurrency;
- RLS and database-role boundaries;
- inbox, outbox, idempotency, timers, waits, leases, and fencing state;
- semantic catalog and schema-governance records;
- metadata and hashes for external artifacts.

### 5.2 PostgreSQL does not own

- model invocation or prompt rendering;
- tool implementation;
- arbitrary workflow interpretation;
- remote process termination;
- provider-specific reconciliation logic;
- raw binary storage;
- product login credentials, commercial catalog, subscriptions, invoicing,
  payments, marketplace rendering, or billing transactions;
- model chain-of-thought.

### 5.3 API owns

- authentication and principal resolution;
- request validation and versioned HTTP contracts;
- external-to-canonical identity mapping;
- transaction-local tenant, principal, correlation, and attempt context;
- platform pool-worker authentication and claim-derived attempt context;
- business authorization beyond tenant RLS;
- run admission, grants, reservation, and grant-filtered read orchestration;
- command/query invocation;
- queue brokering through a separate queue-only connection;
- bounded artifact upload and download;
- normalized errors and idempotency headers;
- generated OpenAPI.

The API must contain no agent loop, tenant-specific hidden workflow, long-running
in-process job, duplicated retry scheduler, or post-response hidden write.

### 5.4 Coordinator owns

- `pg-boss` startup, schedules, retries, dead letters, and redrive;
- due timer and continuation dispatch;
- outbox publication and inbox/dispatch reconciliation;
- stale-attempt detection;
- queue/domain consistency checks;
- retention, archival, and projection rebuild jobs;
- bounded cross-tenant maintenance.

The coordinator does not execute agent work.

### 5.5 Runtime and SDK own

The SDK is the language-facing contract. Cogit Runtime is the primary Python
worker adapter. A worker:

- claims work through the API;
- executes the agent loop;
- renders model-specific input from an authorized context manifest;
- records the exact compiled-input artifact and hash;
- heartbeats with an attempt token;
- records execution evidence;
- settles or parks work through the API;
- keeps only private local recovery/cache/outbox state.

The runtime-local database is never shared coordination authority when AgentDb is
configured.

## 6. Physical data layout

### 6.1 `core`

There is one shared platform schema per AgentDb installation. It contains every
standardized identity, publication, installation, deployment, pool, object
registry, case, run, task, work, event, execution, action, reservation, context,
evidence, policy, coordination, audit, catalog, and governance table.

Every tenant-scoped row contains `tenant_id` directly and is protected by forced
RLS.

### 6.2 `tenant_t_<opaque>`

Every tenant receives one opaque domain schema. It contains:

- customers, contacts, orders, invoices, projects, products, and other typed
  business entities;
- typed state and projections for installed case types;
- reusable domain modules;
- tenant-defined governed extensions;
- approved command/query functions and views.

The schema name is generated and immutable. It never contains an unsanitized
tenant or organization name. There is no schema per agent. Workspaces are logical
scopes inside the tenant; they do not receive separate schemas by default.

The opaque schema name is not a security mechanism. The API role receives no
general tenant-table DML. Approved module functions pin `search_path`,
schema-qualify dynamic access, validate that the module installation belongs to
the authenticated tenant, and expose only cataloged commands/queries.

### 6.3 Support namespaces

- `pgboss` is vendor-managed transport state and is not a public contract.
- `public` contains only approved extensions or temporary compatibility views.
  No application table, command, sequence, or mutable state is owned there.
  `CREATE` on schema `public` is revoked from `PUBLIC` and every runtime role;
  temporary views are owned by a no-login owner, use explicit security barriers
  where applicable, and receive only narrow read grants.
- scratch schemas are isolated, time-limited environments created by the schema
  governance service.
- derived analytical schemas contain rebuildable non-authoritative projections.

`core.schema_migrations` is the immutable applied-migration/checksum ledger.
`core.component_versions` separately records compatible product, schema, API,
queue, OpenAPI, and SDK component versions. Neither table substitutes for the
other, and no combined migration/compatibility ledger exists.

The old conceptual planes—control, runtime, context, governance, integration,
workspace, scratch, and derived—remain design responsibilities. They are not
required to be separate physical PostgreSQL schemas.

## 7. Tenants, organizations, workspaces, and identity

### 7.1 Tenant

A tenant is the hard isolation, ownership, encryption, retention, quota, and
administrative boundary.

`tenants` contains:

- `id uuid`;
- `external_ref text`;
- `slug text`;
- `display_name text`;
- `schema_name name`;
- `isolation_profile`: `shared_cluster` or `dedicated_database`;
- `default_workspace_id uuid`;
- `status`: `provisioning`, `active`, `suspended`, `deleting`, `deleted`;
- `settings jsonb`;
- `retention_profile_version_id`;
- `external_source_revision bigint`;
- `tombstoned_at`;
- audit timestamps.

Tenant slugs are not authorization keys. Deletion creates a tombstone before
physical retention processing. Delayed lifecycle messages cannot resurrect a
newer suspension or deletion.

`shared_cluster` uses the canonical per-tenant domain schema plus tenant columns,
forced RLS, and command authorization. `dedicated_database` deploys the same
logical contracts on an isolated database for regulatory or scale needs; it
does not change API, event, or module semantics. A tenant cannot be `active`
without one tenant-preserving default workspace.

A tenant remains `provisioning` until its opaque schema, baseline modules,
catalog, grants, RLS/security checks, and seed checks complete idempotently.
Provisioning, suspended, deleting, and deleted tenants cannot claim or execute
agent work. Only bounded provisioning/recovery commands are allowed before
activation.

Allowed tenant transitions are:

- `provisioning → active | deleting`;
- `active → suspended | deleting`;
- `suspended → active | deleting`;
- `deleting → deleted`;
- `deleted → provisioning` only through `restore_tenant`.

Every transition compare-and-sets tenant version and source revision. Restore
requires an explicitly authorized source revision greater than the tombstone,
proof that required data is still retained or has been restored, and a complete
rerun of provisioning checks. If retained data cannot be restored, a new tenant
identity is provisioned instead. No delayed or equal-revision message can restore
a suspended/deleted tenant.

### 7.2 Organization

An organization is a legal entity, business unit, department, program, or other
durable organizational scope inside one tenant. It is not the security tenant
itself, although a simple deployment may have one root organization per tenant.

`organizations` contains:

- `id uuid`, also registered as a first-class business object;
- `tenant_id`;
- optional `parent_organization_id`;
- `kind`: `legal_entity`, `business_unit`, `department`, `program`, or approved
  tenant extension;
- `name`, `external_ref`, `status`;
- effective dates and audit timestamps.

Organization hierarchy must remain inside one tenant and must be cycle-free.
Organization membership can grant scoped authority but never bypass tenant
isolation.

### 7.3 Workspace

A workspace is a collaboration, case, or domain scope inside one tenant. It may
belong to an organization and may host many cases and business objects.

`workspaces` contains:

- `id uuid`, registered as a first-class control object;
- `tenant_id`;
- `key`, `name`;
- `status`: `active`, `suspended`, `retired`, or `deleted`;
- exact default policy, retention-profile, and classification-profile versions;
- settings and audit timestamps.

A tenant may use one default workspace. Workspace boundaries are enforced by
authorization and indexed keys, not by trusting a request filter.
The workspace object's `objects.organization_id` is the sole physical owning
organization value; workspace views expose it through a join.

Workspace transitions are `active → suspended | retired`,
`suspended → active | retired`, and `retired → active | deleted`; restoration
revalidates policy and module compatibility. A tenant's default workspace must
remain active. `transition_workspace` rejects suspension, retirement, or
deletion of the default unless `replace_default_workspace` atomically installs
another active same-tenant workspace. Deletion additionally requires no live
object/case references and no legal hold.

### 7.4 Principals and memberships

`principals` represents authenticated or attributed users, agents, and services:

- `id`, `tenant_id`;
- `kind`: `user`, `agent`, `service`;
- `external_ref`, `display_name`, `status`;
- lifecycle revision and tombstone;
- bounded attributes.

Membership tables are explicit:

- `tenant_memberships`;
- `organization_memberships`;
- `workspace_memberships`;
- `teams`;
- `team_memberships`.

Each membership records role, validity interval, grantor, policy version, and
revocation. A principal's statement that it belongs to an organization or case
is not authorization.

### 7.5 Publishers, agent definitions, and immutable versions

Publishable identity is platform-governed and is not a separate tenant logical-
agent row. `publishers` contains:

- `id uuid` and globally unique immutable `publisher_key`;
- `status`: `pending`, `active`, `suspended`, or `revoked`;
- `owner_kind`: `platform`, `organization`, or `tenant`;
- optional owning `organization_id` and `tenant_id`, constrained so exactly the
  owner required by `owner_kind` is present;
- signing policy, accepted signing keys/key versions, and publication authority;
- source revision, tombstone, provenance event, and audit timestamps.

A free-text publisher label never grants publication authority. Tenant-authored,
non-marketplace agents use an authorized tenant-owned publisher row and the same
publication path as every other definition.

`agent_definitions` is the stable publishable identity:

- `id uuid`, `publisher_id`, and immutable `stable_key`;
- display metadata and source repository/import references;
- required runtime family and manifest contract;
- status, provenance, and timestamps.

`(publisher_id, stable_key)` is unique. The manifest, repository, import, and
wire identity is the globally stable `(publisher_key, stable_key)` pair; it
survives database export/import and prevents duplicate definitions before a
database UUID exists.

`agent_versions` is global and immutable after publication. It contains:

- `id`, `agent_definition_id`, and unique semantic version;
- code, package, image, manifest, and dependency digests;
- runtime contract and SDK compatibility versions;
- model/tool/capability requirements and configuration schema;
- publisher signing key/version, signature, publication event, and checksum;
- lifecycle: `draft`, `published`, `deprecated`, or `retired`.

Published content never changes. Deprecation or retirement affects new
selection, not historical attribution. Executions, pools, deployments, and
admission decisions pin the exact immutable version.

### 7.6 Installations, deployments, pools, and workers

`agent_installations` binds one definition to one tenant operating identity:

- `id`, `tenant_id`, `agent_definition_id`, and tenant-unique installation key;
- `principal_id`, constrained to one same-tenant principal whose immutable kind
  is `agent`;
- selected immutable `agent_version_id`;
- schema-validated tenant configuration and secret handles;
- exact capability/policy/entitlement versions;
- status: `installing`, `active`, `suspended`, `revoked`, or `uninstalled`;
- source revision, tombstone, provenance, and audit timestamps.

`(tenant_id, principal_id)` is unique for active operational bindings. The
installation principal is the agent identity inside the tenant; no parallel
logical-agent table exists. Manifests declare requirements but never confer
authority. `capability_grants` grants a principal or installation a namespaced
capability within an explicit tenant, organization, workspace, non-run object,
case, or tool scope and records grantor, policy version, validity, use/quota
limits, delegation policy, and revocation. It cannot target a run or confer run
visibility; run permissions exist only in `run_access_grants`.

`agent_deployments` binds one installation and selected version to an execution
route:

- `id`, `tenant_id`, `agent_installation_id`, and `agent_version_id`;
- compatible `agent_deployment_pool_id`;
- routing, region, endpoint, runtime, concurrency, and policy bindings;
- status, source revision, tombstone, provenance event, and timestamps.

A deployment is tenant-scoped and installation-bound. Composite foreign keys
require its tenant, definition, selected version, and installation to agree.
Changing version or route creates a new deployment revision or explicit
transition; it does not rewrite completed runs or attempts.

`agent_deployment_pools` is platform-scoped shared capacity:

- `id`, globally unique pool key, provider, region, and runtime family;
- one pinned `agent_definition_id` and immutable `agent_version_id`;
- routing/capacity policy, status, health, and audit metadata.

Many compatible tenant deployments may route to one pool. A pool cannot accept
a deployment for another definition/version. `pool_worker_identities` contains
platform worker identity, pool, credential/key version, runtime attestation,
status, validity, and last-seen metadata. A pool worker is not a tenant
principal and has no tenant context before claim.

A shared-pool claim authenticates the worker, validates its pool/version,
selects and locks canonical work through server-derived routing, derives exactly
one tenant, installation, deployment, and effective installation principal,
creates the fenced attempt, and returns an attempt token binding tenant,
installation, deployment, pool, version, work, attempt, and worker. Every later
worker command establishes context from that token. It never accepts a
caller-supplied tenant or fabricates a tenant principal.

### 7.7 External control-plane snapshots

External identity and billing systems own credential lifecycle and commercial
desired state: product accounts, catalog/pricing, subscriptions, invoices, and
payments. AgentDb owns accepted operational state: principals and identity
bindings used by commands, accepted installation/deployment configuration,
revisioned entitlement and quota-policy snapshots, admission, reservations,
usage, and spend evidence.

`external_identity_bindings`, `entitlement_snapshots`, and
`quota_policy_snapshots` record stable source identity, monotonically increasing
source revision, effective interval, exact normalized policy/pricing inputs,
content hash, accepted event, and tombstone. Snapshots are immutable revisions;
one current-head projection may point to the accepted revision. Synchronization
uses stable event IDs, atomic source outbox, idempotent acceptance, tombstones,
and explicit higher-revision restore. A `migration_cutovers` row names the sole
writer for each tenant/resource family. Dispatch and claim never perform a
synchronous control-plane or billing read.

### 7.8 External resource references

`resource_refs` maps stable external identities to canonical object IDs:

- tenant;
- source system;
- resource type;
- external ID and optional source revision;
- canonical `object_id`;
- timestamps.

The unique key is `(tenant_id, system, resource_type, external_id)`. Existing
Cogit IDs remain aliases; `object_id` has a tenant-preserving foreign key to
`objects`. Object-backed cases, runs, tasks, actions, and artifacts resolve
through `object_id`. Principals, publishers, definitions, versions,
installations, deployments, pools, and workers use typed external-reference
columns or mapping tables with real foreign keys. Arbitrary
`internal_type`/`internal_id` polymorphism is prohibited.

## 8. First-class object model

### 8.1 Decision

AgentDb uses a selective common object registry.

Important entities share event-addressable identity, but ordinary child, join,
line-item, and telemetry rows do not become objects merely because they exist.
The registry is not EAV and does not store arbitrary object state.

An entity must be object-backed when at least one of these is true:

- it has an independent durable lifecycle;
- users or agents address it directly;
- it is a permission or retention boundary;
- events, decisions, artifacts, or relationships target it;
- it must retain identity across schema or service boundaries.

Registration is explicit:

| Registration | Entities |
| --- | --- |
| Always object-backed | organizations, workspaces, cases, runs, tasks, work items, work attempts, executions, actions, artifacts, attention items, decisions, handoffs, waits, communications, evaluations, learnings |
| Object-backed when independently addressable | tenant-domain customers, contacts, orders, invoices, products, projects, shipments, Factory runs/sprints/evaluator targets |
| Never object-backed by default | membership rows, task dependencies, event stream positions, queue dispatch internals, line items, join rows, staging records, telemetry spans, derived aggregates |

`objects` is tenant-scoped. Platform publishers, definitions, immutable agent
versions, deployment pools, and pool workers retain typed platform identity and
must not be fabricated as tenant objects. Installations and deployments are
tenant-scoped typed identities but do not become objects merely to participate
in publication routing.

A module may add an object-backed type only through its cataloged registration
policy. Exempting an entity from an “always” class requires a canonical-spec
change, not a local module decision.

### 8.2 `object_types`

`object_types` is the stable semantic identity and
`object_type_versions` contains immutable published definitions. All governed
type catalogs—object, case, event, signal, policy, context-policy, and state
machine—use the same ownership pattern:

- owner kind is exactly one of `platform`, `tenant`, or `module`;
- exactly one matching typed `platform_authority_id`, `tenant_id`, or
  `module_version_id` foreign key is present, and normalized `owner_id` equals
  that selected UUID;
- `(owner_kind, owner_id, namespace, name)` is the stable identity;
- each published version has a unique semantic version, schemas/contract,
  compatibility metadata, checksum, publisher/release provenance, lifecycle,
  and immutable publication event;
- platform versions are published only by signed AgentDb releases, module
  versions by signed module releases, and tenant versions by the governed schema
  workflow;
- operational rows pin one immutable version rather than a mutable type head.

An object-type version additionally records `object_class` (`business`,
`control`, `runtime`, or `evidence`), owning module and typed storage reference,
natural-key definition, event/relationship/retention/classification policies,
optional bounded extension schema, semantic description, and examples.

### 8.3 `objects`

`objects` is identity and governance metadata only:

- `id uuid`;
- `tenant_id uuid`;
- stable `object_type_id uuid` and immutable `object_type_version_id uuid`;
- optional `workspace_id` and `organization_id`;
- `object_class`;
- stable display key and optional display name;
- registration status: `active`, `retired`, `tombstoned`;
- exact classification-profile and retention-profile versions;
- typed storage locator from the catalog;
- `version`, creation, update, and tombstone timestamps.

The typed table owns business state. `objects` must not contain an arbitrary
`data jsonb` column. The object ID is reused as the primary key of its typed
table whenever the table is cohosted. The registry has a primary key on `id`
and unique keys on `(tenant_id, id)` and
`(tenant_id, id, object_type_id, object_type_version_id, object_class)` so
typed tables can use tenant-, stable-type-, and immutable-version-preserving
composite foreign keys. `(object_type_id, object_type_version_id)` has a
composite foreign key to the immutable version's stable parent, so a version
from another type can never be substituted.

Example:

```sql
CREATE TABLE tenant_t_ab12cd34.customers (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    object_type_id uuid NOT NULL,
    object_type_version_id uuid NOT NULL,
    object_class text NOT NULL DEFAULT 'business'
        CHECK (object_class = 'business'),
    customer_number text NOT NULL,
    legal_name text NOT NULL,
    status text NOT NULL,
    version bigint NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    FOREIGN KEY (
        tenant_id, id, object_type_id, object_type_version_id, object_class
    )
        REFERENCES core.objects
            (
                tenant_id, id, object_type_id,
                object_type_version_id, object_class
            ),
    UNIQUE (tenant_id, customer_number)
);
```

The module migration fixes or constrains the allowed stable
`object_type_id` and immutable `object_type_version_id`.
Registration and typed-row creation occur through one protected command.
Protected constraint triggers verify that the object type is global or belongs
to the same tenant, that its declared storage target matches the typed table,
and that no second incompatible subtype claims the same object.

`objects` is the authoritative source of an object's workspace and owning
organization. If both are present, the organization must match the workspace's
organization or an explicit workspace policy must allow the cross-organization
scope. Subtype tables and API responses may expose these as read-only joins, not
independent authorization-bearing columns.

### 8.4 Object relationships

`object_relationship_types` defines namespaced, directed semantics, inverse
labels, allowed source/target types, cardinality, temporal behavior, and whether
the relation is structural, observed, inferred, or proposed.

`object_relationships` contains:

- `id`, `tenant_id`;
- `source_object_id`, `relationship_type_id`, `target_object_id`;
- `role`, confidence, and provenance event;
- `valid_from`, `valid_to`;
- creation and supersession metadata.

Relationships never replace important domain foreign keys. If a relationship is
structurally required for correctness, the typed domain table must also enforce
it with a foreign key or command invariant.

Relationship commands and protected constraint triggers enforce same-tenant
endpoints, allowed source/target object types, temporal overlap, direction, and
declared cardinality. Proposed or inferred relationships are evidence only and
can never confer authority.

`object_access_grants` adds explicit, time-bounded read or operation permissions
for non-case objects. Effective object access combines tenant membership,
organization/workspace role, object-type policy, relationship-derived authority,
classification, and explicit grants. Relationship-derived authority must be
declared by the relationship type; arbitrary graph reachability never grants
access. Run objects are excluded: their only writable ACL is
`run_access_grants`. Generic object list/get/relationship views exclude run
objects and run-linked relationship endpoints; callers use run-specific
security-barrier views so possession of a tenant-wide object permission cannot
reveal run existence or links.

### 8.5 Cases as business objects

A case is always an `objects` row with `object_class = 'business'`, plus one
`cases` row using the same UUID as its primary key. `cases` carries the matching
stable `object_type_id` and immutable `object_type_version_id`; a composite
foreign key and protected constraint trigger require both to equal the object
row type/version and the object type version declared by the pinned
`case_type_version_id`.

A case may itself be the main business object—for example, a request, claim,
review, engagement, or project. It may also coordinate work around other objects,
such as a customer, order, invoice, product, shipment, or installation. Those
links use typed foreign keys and/or `object_relationships`.

The case is not automatically identical to its final product. It is the durable
operational lifecycle connecting the work, evidence, decisions, and effects
that produce or change business outcomes.

### 8.6 Runs as control objects

A run is one submitted top-level or child orchestration, including an
asynchronous query or fan-out batch. It is always an `objects` row with
`object_class = 'control'` plus one `runs` row using the same UUID. It is not a
case, task, queue dispatch, attempt, execution, or session.

`runs` contains:

- `id`, `tenant_id`, matching stable run object type and immutable type version,
  and optional `parent_run_id`;
- submitting principal and optional installation;
- optional `case_id` and `task_id`;
- pinned definition/version/installation/deployment/pool routing tuple when
  publication routing applies;
- status: `queued`, `running`, `waiting`, `succeeded`, `failed`, or `cancelled`;
- request/input artifact, result artifact, error, and bounded metadata;
- exact entitlement, quota, budget, pricing, exchange-rate, routing, and policy
  versions accepted at admission;
- read-only stream-head sequence/hash projected from `event_stream_heads`;
- mutable version and timestamps.

The run may be case-less, case-linked, or task-linked. A task-linked run must
carry the task's case. A case may contain many runs over months or years, and
run settlement never closes a case implicitly.

Admission creates `queued`; the first current attempt may transition to
`running`; durable park/wait transitions to `waiting`; continuation returns to
`queued` or `running`; only explicit governed settlement reaches `succeeded`,
`failed`, or `cancelled`. Cancellation blocks new work and requests active
attempt/action cancellation without erasing evidence. Occupancy is released
only when policy proves the run no longer consumes an active slot.

### 8.7 Run access and admission reservations

`run_access_grants` is the exclusive physical ACL for runs. It records run,
principal, stable permission keys (`run.read`, `run.events`, `run.result`,
`run.artifacts`, `run.cancel`), validity, revocation, exact policy version,
grantor, grant/revoke events, and audit metadata. Submission atomically creates
the submitter's initial grant. Generic `object_access_grants` cannot target a run
object; only run commands and security-barrier run views create or interpret run
permissions.

A current run grant is necessary but not sufficient for disclosure. Event reads
also apply event classification, visible-object-link filtering, and safe payload
projection. Run-linked result artifacts require the run grant plus artifact
classification and purpose checks. An independently shared artifact may use its
own artifact grant, but that grant reveals neither run status nor hidden event
links or sibling artifacts. Public progress is a redacted run-event projection,
not raw evidence. Gateways maintain no duplicate ACL.

AgentDb owns three independent atomic reservation lifecycles:

- `usage_reservations` reserves a quantity against one entitlement/quota window;
- `active_run_reservations` occupies one concurrent-run slot independently of
  metered usage;
- `model_call_budget_reservations` uses the same reservation kernel with a typed
  model-call meter and reserves worst-case input tokens, output tokens, and
  monetary cost before provider dispatch.

Every reservation records tenant, principal/installation, run, meter/scope,
immutable entitlement/quota-policy version, amount/units, idempotency key,
status (`reserved`, `committed`, `released`, `expired`, or `reconciling`),
expiry, source event, and settlement evidence. Usage-window and occupancy rows
are separate so releasing one cannot release the other. Admission locks the
stable quota/budget/occupancy buckets and inserts reservations atomically;
concurrent replicas cannot over-admit.

Unique commitment keys prevent duplicate reservations for one admitted command.
A partial uniqueness rule permits at most one current occupancy reservation per
run and occupancy scope. Commit/release/reconciliation locks the reservation and
bucket, records append-only usage evidence, and cannot make the bucket negative
or exceed its pinned limit.

A model-call budget reservation additionally records model-call intent,
provider/model, worst-case token bounds, pricing-catalog version, exchange-rate
source/time/version, currency, and maximum monetary commitment. The immutable
model-call intent is its idempotency boundary. Settlement records provider
actual usage even for failed or cancelled calls, commits incurred amount, and
releases only the unused amount. No provider dispatch occurs without a current
reservation, and retry cannot reserve the same intent twice.

## 9. Long-running cases

### 9.1 Case type

`case_types` is the stable identity and immutable `case_type_versions` defines
the process-independent contract:

- `case_type_id` and semantic version;
- linked business `object_type_version_id`;
- state JSON Schema;
- state-machine version;
- completion-policy version;
- default priority, classification, and retention;
- optional tenant module;
- status and timestamps.

Case state JSON is allowed because it is bounded by a versioned case-type schema
and represents cross-domain operational state. Canonical customer, invoice,
order, product, and other domain data remains in typed tables.

### 9.2 Case projection

`cases` contains the current operational projection:

- `id uuid`, primary/foreign key to `objects`;
- `tenant_id`, stable `case_type_id`, immutable `case_type_version_id`, and
  stable `object_type_id` plus immutable `object_type_version_id`;
- `source_type`, `source_id`;
- `status`;
- optional `current_stage`;
- `current_goal`;
- optional `process_id`, `process_version`;
- `priority`;
- `current_state_version`;
- read-only case stream-head sequence/hash projected from
  `event_stream_heads`;
- `opened_at`, `completed_at`;
- `final_outcome`;
- SDK-compatible `error` and structured `error_details`;
- bounded metadata;
- mutable-row `version` and timestamps.

Source-less cases are valid. `source_type` and `source_id` are either both null
or both populated. A partial unique index on
`(tenant_id, source_type, source_id)` applies only when both are populated.
`find_or_create` requires a populated source key; ordinary `create_case` may
create a source-less case. Additional source aliases use tenant-qualified
`resource_refs` to the case object.

The `objects` row is authoritative for organization/workspace scope. The active
`case_participants` row with role `owner` is authoritative for ownership.
Convenience views may expose `organization_id`, `workspace_id`, and
`owner_principal_id` on a case response, but no independently writable duplicate
exists in `cases`.

### 9.3 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing
    processing --> waiting_for_input
    processing --> waiting_for_approval
    processing --> retrying
    retrying --> processing
    waiting_for_input --> processing
    waiting_for_approval --> processing
    processing --> succeeded
    processing --> failed
    pending --> cancelled
    processing --> cancelled
    waiting_for_input --> cancelled
    waiting_for_approval --> cancelled
    retrying --> cancelled
    failed --> processing: authorized reopen
    succeeded --> processing: authorized reopen
```

Rules:

- a case may have no active work while waiting;
- retrying one attempt does not require the case to be `retrying`;
- case-level `retrying` is used only when a versioned case policy pauses or
  reschedules the overall lifecycle for a recoverable systemic condition;
  ordinary task/work retries remain below the case;
- terminal tasks, attempts, or executions never imply a terminal case;
- completion requires an explicit authorized command and a successful
  deterministic completion-policy evaluation;
- reopening records actor, reason, prior outcome, and a new event;
- cancellation stops new dispatch and requests cancellation of active work but
  does not erase evidence; non-dispatched actions cancel/expire atomically,
  while possibly dispatched actions enter reconciliation rather than being
  falsely cancelled;
- users interact with the case, not with a permanently assigned agent identity.

### 9.4 Participants and authority

`case_participants` replaces JSON agent assignment:

- `id`, `tenant_id`, `case_id`, `principal_id`;
- role: `owner`, `coordinator`, `worker`, `reviewer`, `requester`, `approver`,
  `observer`, or versioned extension;
- status and validity interval;
- role-policy version and bounded constraints;
- join, leave, and attribution metadata.

Exactly one non-overlapping active `owner` participant exists for an active
case. Owner transfer takes the case lock and atomically ends the prior interval,
creates the new interval, updates events, and preserves history. A case-type
policy may explicitly permit plural ownership; when it does, the singular owner
projection is unavailable rather than arbitrarily selecting one.

A `coordinator` may decompose and assign work; a `worker` may claim compatible
work and submit evidence. One principal may hold multiple compatible roles.
Legacy `assignedAgentIds` projects active coordinator and worker agent
principals.

`case_role_permissions` maps versioned roles to operations.
`case_access_grants` adds bounded per-case, field, and artifact permissions.

The stable core permission keys are:

- `case.read`, `case.transition`, `case.complete`, `case.reopen`;
- `participant.manage`;
- `task.create`, `task.assign`, `task.transition`;
- `work.create`, `work.claim`, `work.settle`;
- `evidence.read`, `evidence.link`;
- `action.prepare`, `action.approve`, `action.reconcile`;
- `attention.request`, `decision.record`, `handoff.create`;
- `communication.read`, `communication.send`;
- `context.compile`.

Modules may add namespaced keys but cannot redefine core semantics.

Tenant membership alone is insufficient. Every case command checks active
membership, case role, explicit grants, capabilities, artifact classification,
separation-of-duty policy, and—when a worker acts—the current attempt token.

### 9.5 State versions

`case_state_versions` is immutable:

- `tenant_id`, `case_id`, `version`;
- schema-validated `state jsonb`;
- state-schema version;
- creator principal;
- cause event ID and case sequence;
- state hash;
- timestamp.

Unique: `(tenant_id, case_id, version)`.

A state-changing command locks or compare-and-sets the case, inserts the next
state version, appends the event and stream position, updates the case projection,
and writes required outbox records in one transaction.

### 9.6 State-fact provenance

`case_state_facts` is an immutable subordinate provenance ledger, not another
case-state authority. Each assertion is tied to an exact
`(tenant_id, case_id, state_version, path)` and causing generic event and records
origin (`declared`, `detected`, `inferred`, or `imported`), confidence, evidence,
precedence, operation (`assert`, `supersede`, or `retract`), and the exact prior
assertion when correcting.

Rows cannot update `cases` or `case_state_versions` independently. The
state-changing command applies declared precedence, inserts the state version,
provenance assertions, generic event and stream position, projection update,
and outbox effects atomically. Corrections append superseding/retracting
assertions and events. An effective-facts view may expose current assertion
heads, but it is never independently writable truth.

### 9.7 Tasks and completion

A case contains zero or more tasks and may span many agents and systems. Task
completion contributes evidence to the case completion policy but never closes
the case automatically.

Completion policy may require:

- required tasks and dependency outcomes;
- approvals and separation-of-duty checks;
- required artifacts and validations;
- evaluations meeting thresholds;
- no unresolved high-severity attention item;
- every external action terminal or explicitly reconciled;
- mandatory communications completed;
- typed domain invariants satisfied.

### 9.8 Intake and case resolution

Inbound identities are deliberately non-overlapping:

- `inbox_messages` is transport receipt, signature verification, raw
  artifact/reference, and deduplication;
- `case_intakes` is the one typed durable accepted item before case resolution,
  linked to its inbox message or raw artifact when applicable;
- `case_resolution_candidates` is an immutable set of resolver proposals,
  scores, rules/version, evidence, and accepted/rejected decision;
- `signals` is normalized condition and feedback, never transport receipt;
- `ingestion_sources`, `import_batches`, and `import_records` handle bulk
  import; an accepted record creates or links one intake only when it enters
  case resolution.

Intake rows are mutable control projections, not event streams. Acceptance,
candidate creation/decision, case attachment, correction, quarantine, and
rejection each emit the generic event envelope. Ambiguous resolution creates
attention or quarantine; it never silently creates a duplicate case.

## 10. Events and immutable traces

### 10.1 Event model

AgentDb uses one immutable event envelope with explicit stream membership.

`events` contains:

- `id uuid`;
- required `scope_kind`: `platform` or `tenant`;
- nullable `tenant_id`, present if and only if scope is `tenant`;
- stable `event_type_id` and immutable `event_type_version_id`;
- namespaced event name and pinned canonical encoding version;
- category: `business`, `runtime`, `security`, `governance`, or `integration`;
- source system, source event ID, and idempotency key;
- `occurred_at` from the source and `recorded_at` from AgentDb;
- authenticated/effective principal, installation, agent version, pool worker,
  and service attribution where applicable;
- correlation ID and optional causation event ID;
- bounded payload or payload artifact reference;
- immutable typed-extension commitment where applicable;
- canonical payload hash and record hash;
- exact classification-profile and retention-profile versions.

`occurred_at` is informational ordering. Source clocks are not trusted to define
case or execution order.

`event_types` is a stable identity and immutable `event_type_versions` records
semantic version, payload schema, compatibility, allowed categories,
classification/retention defaults, checksum, publisher/release provenance, and
lifecycle. It follows the platform/tenant/module owner constraints in Section
8.2. Every event pins one published immutable version.

Platform types are published only by signed AgentDb releases, module types by
signed module releases, and tenant types by the governed schema workflow.
Platform events attribute publishers, definitions, versions, pools, and workers
through immutable typed extension/link tables—`event_publishers`,
`event_agent_definitions`, `event_agent_versions`,
`event_deployment_pools`, and `event_pool_workers`—with real foreign keys.
They do not fabricate tenant objects or use arbitrary polymorphic IDs.

### 10.2 Multi-object attribution

`event_objects` is a tenant-scoped immutable attribution-assertion ledger:

- `assertion_id`, `tenant_id`, `target_event_id`, `object_id`;
- role: `primary`, `subject`, `input`, `output`, `context`, `affected`,
  `evidence`, or namespaced extension;
- operation: `add` or `retract`;
- `asserted_by_event_id` and optional `supersedes_assertion_id`;
- attribution metadata and canonical assertion hash.

One event may concern a case, customer, invoice, task, action, and evaluation
without putting nullable foreign keys for every possible domain entity into the
event table.

Only tenant-scoped events may use `event_objects`. A platform event enters the
platform audit stream and uses typed platform-resource links. It cannot link to
a tenant object. When an authorized platform change causes tenant operational
state to change, the tenant command emits a separate tenant-scoped fact linked
by causation.

The complete initial `add` set targets and is asserted by the new event, is
inserted in the same transaction, and is part of the event's canonical record
hash. A later correction event appends an `add` or `retract` assertion targeting
the original event and superseding the exact current assertion. It never edits
or deletes the original link.

There is one root assertion chain per
`(tenant_id, target_event_id, object_id, role)`, and only one assertion may
supersede a given assertion. Corrections serialize under a target-event advisory
lock. `event_attribution_heads` is the mutable projection keyed by that tuple and
points to the current terminal assertion. `effective_event_objects` exposes
heads whose operation is `add`; event authorization and ordinary timeline
queries use this view. Historical/audit queries may inspect the full chain.

Every assertion authored by a correction event is included in that correction
event's canonical record hash, and the correction event is appended to every
affected case/run/execution stream plus the tenant audit stream. Only the
authorized `correct_event_attribution` command may create correction assertions.

`event_relationships` is reserved for relationships that are not the direct
causation edge, such as `correlates_with`, `corrects`, `supersedes`, or an
explicitly labeled `inferred_cause`. It records relationship type, provenance,
confidence, and whether the assertion is observed or inferred. Inferred
relationships never replace the producer-recorded causation edge.
Every relationship assertion is append-only, has its own canonical hash, and is
created by an attributed event.

### 10.3 Ordered streams

`case_event_stream` contains:

- `tenant_id`, `case_id`, `sequence`, `event_id`;
- previous stream hash and resulting stream hash;
- recorded timestamp.

The sequence is strictly increasing and authoritative within a case. Gaps are
valid, but positions are never reused or renumbered.
`(tenant_id, case_id, event_id)` is also unique, so retrying acceptance cannot
position the same fact twice in one case stream.

`run_event_stream` provides the caller-facing authoritative cursor across run
lifecycle, work, and multiple executions. It must not synthesize order from
timestamps or merge execution-local sequences at read time.
`execution_event_stream` provides authoritative order inside one execution.
`tenant_audit_stream` orders tenant security/governance, admission, and
correction events. `platform_audit_stream` orders platform publication, pool,
worker, security, governance, and correction events.

Each stream table has unique `(stream identity, sequence)` and `(stream
identity, event_id)` constraints. `event_stream_heads` is the mutable allocation
projection and stores next sequence, current hash, and version. Its physical
identity is null-safe:

- tenant heads have a partial unique key on
  `(tenant_id, stream_kind, stream_id)` where `scope_kind = 'tenant'` and
  `tenant_id IS NOT NULL`;
- platform heads have a partial unique key on `(stream_kind, stream_id)` where
  `scope_kind = 'platform'` and `tenant_id IS NULL`;
- checks require exactly the tenant-nullability implied by `scope_kind`.

Head creation uses `INSERT ... ON CONFLICT` against the applicable partial
unique key followed by `SELECT ... FOR UPDATE`; concurrent first appends cannot
create or lock distinct platform heads. Case, run, and execution rows may expose
their head through a constrained read projection; they do not own a second
allocator.

Business facts belong in applicable case and run streams. Runtime observations
belong in run and execution streams. A runtime observation that causes a
distinct accepted business fact produces causally linked events; the same
occurrence is never independently authored in separate event tables.

An event may be positioned in multiple case streams when one accepted fact
legitimately affects multiple cases. Each case assigns its own sequence.

Specialized audit, call, and trace tables are extensions or projections of the
base event: their primary key references `events.id`, or their lifecycle is
fully represented by linked events. They do not author a second unrelated fact
for the same occurrence.

An event may participate in the complete stream set required by its accepted
fact: platform audit, or tenant audit plus zero or more case streams and
optional run/execution streams. Every participating stream position commits in
the same transaction as the event.

### 10.4 Canonical append algorithm

Every typed event-producing command uses this algorithm:

1. Before opening the event transaction, allocate or reload a durable
   `artifact_upload_lease` in a short transaction keyed by uploader, operation,
   and upload idempotency key. The fenced lease records the staging key,
   expected bounds, generation, status, and expiry. Stream the body, finalize an
   immutable object-store version, verify byte count/content hash, and mark the
   lease `finalized`. No canonical artifact/event row is visible yet.
   Object-store network I/O is prohibited while database resource or stream
   locks are held.
2. Open the transaction. Acquire the command idempotency/admission record and
   current upload lease in the first lock class in Section 21.2. Validate its
   generation, reject a cleanup-claimed/stale lease, and transition it to
   `consuming`; then acquire every governed resource lock in the remaining
   global order and create/reuse the pending canonical artifact identity.
   Preallocate the event UUID and every initial attribution assertion UUID.
3. Canonicalize the payload or immutable payload commitment with the pinned
   encoding version. Normalize initial
   attribution assertions and sort by
   `(object_id, role, operation, assertion_id)`.
4. Compute `record_hash` over the immutable envelope, payload or payload
   commitment, and sorted assertions. Stream positions are excluded because one
   event may enter several streams.
5. Derive the complete platform/tenant/case/run/execution stream set and sort it
   by `(scope_kind, tenant_id NULLS FIRST, stream_kind, stream_id)`. Ensure each
   head through the applicable null-safe unique key, then lock every
   `event_stream_heads` row in that order.
6. For each stream, read the current head, assign the next committed sequence,
   compute the new stream hash from stream identity, sequence, `record_hash`,
   and previous hash, and stage the position and head update.
7. Insert the event, typed event extension, initial attribution assertions,
   stream positions, head updates, policy/evidence records, and outbox/timer
   rows, then transition the consumed upload lease to `committed`, in the same
   transaction.
8. On a uniqueness conflict for source or idempotency key, load the accepted
   commitment. An identical request returns the existing event and positions;
   a different commitment returns `idempotency_conflict`.
9. On serialization or stream-head conflict, roll back the entire transaction
   and retry from the resource/stream lock step using the same command
   idempotency key. No event or position becomes partially visible.
10. Correction events use the same algorithm; their `record_hash` includes
    every attribution assertion authored by the correction.

Only committed sequence positions matter. Implementations may leave gaps but
never renumber, overwrite, or expose two events at one position. ID allocation,
artifact staging/finalization, failed retries, or rolled-back work cannot make
an event or position visible without the complete accepted transaction.
Unreferenced staged/finalized objects remain noncanonical and are removed by a
bounded cleanup. Cleanup uses `FOR UPDATE SKIP LOCKED` to claim only an expired
`allocated`, `uploading`, or `finalized` lease, increments its fencing
generation, marks it `cleanup_claimed`, and rechecks that no canonical artifact
or consuming lease references the key/hash before external deletion. A command
that loses that race must reallocate/reupload and cannot commit the old
generation. A
`consuming` lease is held by the event transaction and cannot be claimed; a
`committed` lease is never deleted by orphan cleanup. Deletion success/failure
is recorded idempotently. Retries before cleanup reuse the same immutable
object.

### 10.5 Immutability

Events, stream positions, state versions, decisions, finalized evaluations,
published artifacts, action evidence, event-object links, event-relationship
assertions, and audit records:

- have no application `UPDATE` or general `DELETE` grant;
- reject mutation through triggers owned by a non-runtime role;
- are corrected only by superseding records and correction events;
- include canonical hashes;
- are anchored to externally signed or write-once storage at the cadence required
  by the applicable platform or tenant integrity profile.

Canonical event encoding is versioned. Baseline `agentdb-event-v1` constructs
one commitment JSON object containing exactly: encoding version; event ID;
scope kind and tenant ID; event type and immutable type-version IDs; namespaced
event name; category; source system/event/idempotency identities; occurred and
recorded times; authenticated/effective principal, installation, agent-version,
pool-worker, and service attribution; correlation and causation IDs; canonical
payload hash plus inline payload or immutable payload commitment;
typed-extension commitment; classification- and retention-profile versions;
and the deterministically sorted attribution assertions authored by the event.
Computed `record_hash`, stream positions/hashes, anchors, mutable projections,
and database/storage implementation metadata are explicitly excluded, so the
hash input is not self-referential.

Optional fields are present as JSON `null`; UUIDs are lowercase hyphenated
strings; timestamps are UTC RFC 3339 strings with exactly six fractional
digits; counters and sequences are canonical base-10 integer strings without
leading zeroes (except `0`); arbitrary-precision decimals are normalized
decimal strings; and hashes are lowercase hexadecimal strings. Event payload
schemas prohibit JSON integers outside the IEEE-754 exact safe range unless the
value is represented by a schema-defined decimal string. The object is encoded
as RFC 8785 canonical UTF-8 JSON.

`record_hash` is SHA-256 over the literal ASCII bytes
`agentdb.event.record.v1\0` followed by those canonical JSON bytes. Baseline
stream encoding constructs an RFC 8785 object containing explicit scope kind,
tenant ID or `null`, stream kind, stream ID, sequence as the canonical decimal
string,
`record_hash`, and previous hash or `null`; its hash input is the literal ASCII
bytes `agentdb.event.stream.v1\0` followed by the canonical JSON bytes.
Algorithm/encoding version is stored with every event, stream head/position,
and anchor. Stage 0 publishes cross-language Node/Python/PostgreSQL golden
fixtures covering nulls, Unicode, timestamp/UUID normalization, numeric
boundaries, payload commitments, attribution sorting, and both hash formulas;
no event migration is accepted until every implementation produces identical
bytes and hashes.

A hash chain detects tampering only when a trusted anchor is retained outside the
mutable database. AgentDb must not claim cryptographic tamper-proofing from an
unanchored database hash alone.

Production profiles must anchor platform-audit, tenant-audit, case, run, and
execution stream roots.
Local/test profiles may disable external anchoring only when the capability and
resulting assurance reduction are reported explicitly by health and verification
commands.

`audit_events` is an immutable event extension containing effective and
authenticated principal, service/database role, operation, target resources,
outcome, request/correlation/client metadata, policy evaluation references,
before/after commitments where permitted, and record hash.

`integrity_anchors` records stream/audit scope, inclusive sequence or time range,
encoding/hash algorithm, Merkle or stream root, signer and key version,
signature, write-once external locator, anchor time, and latest verification
state. Anchor keys are external to the database.

Retention deletion is performed only by a separately owned, bounded, audited
function after legal-hold and retention checks. Deletion itself emits an audit
record and leaves the permitted tombstone or aggregate proof. A stream envelope
and its hash commitment remain when policy allows payload erasure; payload
artifacts may be cryptographically erased while their pre-existing commitment
remains. Hashed event fields and inline payloads are never replaced in place;
sensitive payloads must therefore be externalized at creation. An append-only
retention overlay marks an artifact unavailable. If law requires envelope
deletion, a signed retention manifest records the removed range so chain
verification reports an authorized gap rather than silently appearing intact.

### 10.6 Immutable execution trace

The immutable trace consists of:

- execution lifecycle events;
- model-call request/response artifact hashes and usage metadata;
- tool-call intent, arguments artifact, result artifact, and status events;
- state transitions and signals;
- context manifest and exact compiled-input snapshot;
- checkpoints;
- action intent/attempt/reconciliation events;
- actor, agent version, code digest, policy versions, and correlation IDs.

Executions, events, model calls, tool calls, and action attempts carry normalized
telemetry references where available:

- provider and project/tenant-safe project reference;
- trace ID, span ID, and parent span ID;
- capture level: `none`, `metadata`, `redacted`, or `full`;
- capture status: `complete`, `truncated`, `redacted`, or `unavailable`;
- capture-policy version and dropped-attribute count.

AgentDb stores stable provider identifiers, never a brittle observability UI
URL. Missing or policy-suppressed telemetry is represented explicitly rather
than appearing complete.

Mutable execution or step rows are convenience projections. The trace remains
append-only and can explain every projection transition.

AgentDb records model inputs, outputs, concise decision summaries, evidence, and
policy results. It must not require or expose hidden chain-of-thought.

### 10.7 Event ingestion

At-least-once submission is deduplicated by
`(scope_kind, tenant_id, source_system, source_event_id)` or a scoped
idempotency key, with null-safe platform uniqueness. External clients do not
receive a general ability to append arbitrary facts. They invoke typed commands
or `ingest_signal`; those operations validate authority and emit attributed
events through the canonical append algorithm.

Email, upload, API, webhook, chat, schedule, provider callback, and human UI
entry points first use `inbox_messages` for transport receipt and deduplication,
then one `case_intakes` row when accepted for case resolution. They use the same
versioned case-resolution rules and source/object identity map and update one
canonical case when they concern the same lifecycle. Signals remain normalized
conditions; bulk ingestion remains source/batch/record reconciliation.
Ambiguous resolution is quarantined or sent to attention rather than creating
channel-specific realities or a second case.

## 11. Tasks, work, queue transport, and attempts

### 11.1 Task

A task is a durable objective or obligation inside a case. `tasks` contains:

- `id`, registered as a control object;
- `tenant_id`, `case_id`;
- optional parent task;
- `kind`, `title`, `description`;
- status: `planned`, `blocked`, `ready`, `in_progress`, `waiting`, `succeeded`,
  `failed`, `cancelled`;
- priority and due time;
- input/output contract references;
- state-machine version;
- mutable-row version and timestamps.

`task_assignments` records one or more accountable, responsible, reviewer, or
observer assignments to principals, installations, teams, or capability selectors,
with validity, assignment event, acceptance, and release. A task may retain a
single current accountable assignment in a read view, but `tasks` contains no
independently writable assignment duplicate. The assignment rows are
authoritative. Exactly one non-overlapping active `accountable` assignment is
allowed unless the task-kind contract explicitly declares plural
accountability; transfer occurs atomically under the case lock.

### 11.2 Dependencies

`task_dependencies` records:

- tenant;
- task and predecessor task;
- dependency type: `success`, `completion`, `artifact`, `approval`, `signal`, or
  versioned extension;
- optional deterministic condition;
- creation event and timestamp.

Self-dependencies and cross-case dependencies are rejected by default. Adding an
edge takes a case-scoped advisory lock and rejects cycles. Cross-case
dependencies require an explicit relationship type and deadlock-safe policy.

### 11.3 Work item

A work item is one semantic dispatchable unit for a task, a run, or both:

- `id`, registered as a control object;
- `tenant_id`, nullable `case_id`, nullable `task_id`, nullable `run_id`;
- optional installation/deployment/pool/agent-version publication routing tuple;
- queue/capability route;
- kind and bounded payload or artifact reference;
- status: `pending`, `available`, `claimed`, `parked`, `succeeded`, `failed`,
  `dead`, `cancelled`;
- priority, availability, expiry, and deadline;
- max attempts, current attempt number, current attempt ID;
- deduplication and idempotency keys;
- required agent/runtime/tool capabilities;
- exact state-machine and routing/retry-policy versions;
- mutable version and timestamps.

The semantic work item survives queue replacement and may produce several
attempts.

Parent and routing invariants are exact:

- at least one of `task_id` or `run_id` is required; `case_id` alone is
  insufficient;
- run-only work has `run_id`, no task, and either no case or the run's optional
  case;
- task-only work has `task_id`, its required case, and no run;
- run-plus-task work has both parents and their common case;
- when `task_id` is present, `case_id` is required and equals the task's case;
- when `run_id` is present, the run's routing tuple is copied and constrained;
- when both are present, `run.case_id`, `task.case_id`, and
  `work_item.case_id` agree;
- a case-less query uses `run_id` with no task or case;
- a principal-routed task may omit publication routing; a pool-routed run
  carries installation, deployment, pool, and immutable agent version;
- cancellation or authorization denial on either attached parent blocks new
  work, and deny wins when both authorities apply;
- settlement may update run and task projections but never closes a case
  implicitly;
- run results, task outputs, and execution evidence retain distinct typed links
  and ownership.

Composite foreign keys and protected constraint triggers enforce these
run-only, task-only, and run-plus-task rules, including same-tenant and routing
agreement.

### 11.4 Queue dispatch

`queue_dispatches` maps semantic work to transport:

- `id`, tenant, work item;
- provider, server-derived internal route, and routing-policy version;
- preassigned transport UUID and vendor job ID;
- dispatch number;
- optional `supersedes_dispatch_id`;
- status and provider timestamps;
- request hash, reconciliation state, error;
- creation event and timestamps.

`pg-boss` owns atomic delivery, transport retries, schedules, priority, and dead
letters. AgentDb owns semantic attempt limits, business status, fencing, evidence,
and reconciliation.

`(provider, transport_job_id)` and `(tenant_id, work_item_id, dispatch_no)` are
unique. The deterministic transport UUID is persisted with the semantic
dispatch and outbox before send, then supplied as the vendor job ID. A duplicate
send therefore resolves to the same transport identity.

### 11.5 Work attempt

`work_attempts` records one claimed effort:

- `id`, registered as a runtime object;
- tenant, work item, exact queue dispatch, routing-policy version, attempt number;
- effective tenant principal and optional immutable agent version;
- claimant kind: `tenant_principal` or `pool_worker`, with exactly one matching
  claimant foreign key;
- installation, deployment, pool, and pool-worker identity when pool-routed;
- hashed attempt token and fencing generation;
- status: `claimed`, `running`, `parked`, `succeeded`, `failed`, `expired`,
  `cancelled`;
- claim, lease-expiry, heartbeat, start, and finish timestamps;
- checkpoint, result, and error references;
- settlement idempotency key.

Unique: `(tenant_id, work_item_id, attempt_no)`.

Claim returns the plaintext token once. AgentDb stores only a secure hash. Every
worker-originated mutation revalidates tenant, claimant, installation,
deployment, pool/version route, active status, current attempt pointer, token,
and fencing generation. This includes case/run/task changes, evidence links,
execution writes, waits, handoffs, attention requests, and action
preparation—not only heartbeat and settlement.

An expired worker may continue running remotely, but it cannot commit through
AgentDb. Queue expiration is not remote process termination.

### 11.6 Claim, heartbeat, park, and settlement

Claim has two explicit authentication entries:

1. An ordinary user, service, or installation principal calls
   `begin_request` with tenant context, then `claim_work` on a
   server-authorized tenant/capability route.
2. A pool worker authenticates as a platform `pool_worker_identity` and calls
   `claim_pool_work` without selecting a tenant. No ordinary
   `begin_request` tenant context is accepted for that path.

Both paths use the same semantic claim:

1. The API derives the internal route; the caller cannot select an arbitrary
   physical queue.
2. The trusted queue adapter atomically fetches one authorized opaque dispatch
   through the pinned public `pg-boss` API.
3. The claim command validates dispatch, pool/worker/version and canonical
   deployment route, locks the work item, and derives its tenant,
   installation, deployment, effective principal, case/task/run, and version.
4. AgentDb validates parent authorization/cancellation, availability, attempt
   limits, capabilities, entitlement, and exact routing.
5. AgentDb creates the attempt, stores the token hash, updates the current
   pointer, and emits generic events in one transaction.
6. The response returns work and attempt identity, the one-time token, derived
   scope/routing, lease, and deadline.

If the queue backend cannot provide tenant/capability-isolated fetch routes, only
a trusted all-tenant broker may fetch. It assigns a fetched job after core
authorization and never exposes a foreign job to a tenant worker.

If validation rejects a fetched job before attempt creation, the API records a
transport disposition without creating a semantic attempt:

- already settled, cancelled, dead, or superseded work: idempotently complete
  the vendor job;
- missing, malformed, tenant-mismatched, or stale dispatch identity: persist a
  quarantine/reconciliation record and attention item, then complete the
  original job;
- claimant-specific capability/availability denial: release or reschedule
  without consuming a semantic attempt; if the pinned vendor API lacks a safe
  release operation, first commit one deterministic replacement dispatch and
  outbox row with `supersedes_dispatch_id` and bounded backoff, then complete the
  old job;
- exhausted semantic attempts: transition work to `dead`, create attention, and
  complete the vendor job;
- transient core/database failure: create no attempt and allow a short bounded
  transport retry/lease expiry.

Every path is keyed by dispatch identity and is safe if interrupted. A
deterministic rejection must not loop until vendor dead-letter by accident.
Redelivery of a superseded job detects the committed replacement and completes
the old job idempotently. A crash cannot occur after old-job completion while
the replacement exists only in process memory.

Heartbeat:

- requires the current token;
- validates core state without extending it;
- touches the exact transport job and records the provider-observed expiry;
- locks and revalidates the same current attempt/fencing generation before
  extending the domain lease;
- never revives an expired or replaced attempt;
- is idempotent for the same fencing generation.

A transport touch followed by failed core revalidation is safe but may delay
redelivery until the bounded transport lease expires. Reconciliation reports and
repairs lease divergence.

Park:

- atomically commits checkpoint/result, parked attempt/work/run/task projection,
  durable wait, continuation template/idempotency key, and immutable events;
- completes the exact transport job only after that semantic transaction commits;
- creates no worker that sleeps for the wait duration.

If transport redelivers after the semantic park committed, claim returns
`already_parked` and idempotently completes the vendor job without executing
work. If transport completion fails, reconciliation retries it; the durable wait
remains authoritative.

Settlement:

- locks work and attempt;
- validates the token and current pointer;
- records result/error and immutable event;
- updates run/task/work projection as applicable;
- commits the semantic outcome first;
- completes/fails the exact transport job second and records reconciliation;
- rejects stale settlement with a structured conflict.

If transport redelivers after semantic settlement, claim returns
`already_settled` and the API idempotently completes the duplicate vendor job.

## 12. Executions, sessions, steps, and checkpoints

### 12.1 Execution

An execution is one agent-loop run, never the case itself. `executions` contains:

- `id`, registered as a runtime object;
- tenant and non-null `work_attempt_id` in every production profile;
- inherited nullable case, task, and run IDs;
- inherited installation, deployment, pool, pool-worker/effective principal, and
  immutable agent version;
- optional parent execution and session;
- mode: `execution` or `schema_planning`, plus the exact authorizing capability
  grant;
- trigger and SDK-compatible status;
- exact runtime/model/policy, module, semantic-catalog, and tenant-schema release
  digests;
- context manifest and compiled snapshot;
- read-only execution stream-head sequence/hash projected from
  `event_stream_heads`;
- input/output summaries;
- start, finish, usage, outcome, and error projection;
- mutable version and timestamps.

An execution is created only after a fenced claim succeeds. Its tenant,
case/task/run and publication routing columns are inherited from and constrained
against the attempt's work item: case is null for case-less run work; run is
null only for task-only case work; task always implies case. Historical imports
use an explicit synthetic imported attempt rather than a null production parent.
An attempt may have multiple executions after a controlled resume, and an
execution may perform multiple model or tool calls. The linkage remains
explicit. Query acceptance never pre-creates an execution.

### 12.2 Session

A session provides conversational or model continuity. It may relate to a case,
run, and many executions, but:

- it is not authoritative case or run state;
- deletion or truncation cannot delete case/run truth;
- a case or run may continue with a new session;
- access follows run grant, case, and artifact policy as applicable.

### 12.3 Steps, model calls, and tool calls

`execution_steps` is an ordered convenience projection with:

- tenant, execution, unique step order;
- kind, status, timing;
- input/output artifact references;
- error and usage summaries.

`model_calls` and `tool_calls` provide specialized normalized records for
queryability. Their lifecycle events and immutable evidence remain in the event
ledger. Tool calls reference the exact tool version and grant used. Secret
values are never stored in call arguments or trace payloads.

Every model call has one immutable model-call intent before provider dispatch
and references its current `model_call_budget_reservation`. The command reserves
worst-case tokens and cost against pinned pricing/exchange-rate versions, then
records actual provider usage and settles incurred/released amounts even when
the call fails or is cancelled. The intent key prevents retry from reserving or
dispatching twice.

### 12.4 Checkpoints

`checkpoints` contains:

- tenant, execution, attempt;
- monotonically increasing checkpoint number;
- nullable case/task/run plus work/attempt identity and publication route;
- installation, agent version, code, model, tool, policy, module, catalog, and tenant-schema
  compatibility requirements;
- execution mode and authorizing grant;
- deterministic resume cursor;
- state artifact and hash;
- completed action IDs;
- pending action and wait IDs;
- context manifest;
- resume-format version;
- timestamp.

A checkpoint supports future execution. It is not a command to replay previous
effects and does not preserve a Python stack or open database transaction.
Resume cannot change execution mode; a mode change starts a new execution with
a newly authorized grant.

### 12.5 Resume

Resume:

1. verifies the checkpoint and compatibility;
2. rereads current run, case, task, object, policy, and action state as
   applicable;
3. rejects or migrates an incompatible resume format;
4. reconciles uncertain actions before dispatch;
5. reconstructs bounded current context;
6. creates a new attempt/execution as required;
7. links the new execution to the checkpoint and prior execution.

Resume does not promise identical model output. It promises safe continuation
from canonical current truth and recorded evidence.

## 13. Context, memory, artifacts, and communications

### 13.1 Context items

`context_items` stores durable, versioned context units:

- ID and tenant;
- kind and authority class;
- content artifact/reference and hash;
- provenance principal, event, object, execution, and source;
- valid/effective interval;
- superseded item/version;
- exact classification-profile, retention-profile, and content-schema versions;
- timestamps.

Authority classes include:

- `canonical`: authoritative current business fact;
- `evidence`: immutable source or observation;
- `instruction`: approved operating instruction;
- `preference`: soft guidance;
- `summary`: derived compression;
- `conversation`: communication history;
- `hypothesis`: unaccepted interpretation.

Derived or model-authored context never silently overrides canonical typed state.

### 13.2 Context links

`context_links` associates an item with objects, cases, runs, tasks, artifacts,
principals, policies, or tenant-domain resources using a typed relationship.
Access is the intersection of:

- principal and case/run/object authorization;
- item classification;
- artifact visibility;
- purpose and retention policy.

### 13.3 Context policies

`context_policies` provides stable identity and immutable
`context_policy_versions` define:

- mandatory and excluded authority classes;
- selection, ranking, recency, and diversity rules;
- redaction and classification rules;
- token/byte budgets and reserved sections;
- live-reference and historical-mode behavior;
- required unresolved signals, decisions, instructions, and evidence;
- compiler compatibility and tests.

`context_policy_bindings` scopes an exact version to tenants, organizations,
workspaces, case/task/object types and instances, definitions, installations,
immutable agent versions, tools, or execution triggers. A binding records
priority, validity, mandatory/overlay mode, and provenance.

Primary binding scope order is explicit:

1. exact execution trigger;
2. task instance;
3. case instance;
4. run instance;
5. object instance;
6. installation;
7. immutable agent version;
8. agent definition;
9. task type;
10. case type;
11. object type;
12. workspace;
13. organization;
14. tenant;
15. platform.

The first rank containing a valid primary binding wins; highest explicit
priority applies only among bindings at that identical rank. Different primary
versions tied at the same rank and priority fail closed—binding ID never chooses
security-affecting behavior. Module-defined scope kinds must declare their rank
in the signed module.

All applicable mandatory overlays compose: classification/redaction takes the
most restrictive result, budgets take the minimum, mandatory inclusions union,
and an exclusion cannot remove a mandatory authority item. An unresolved hard
conflict fails closed and creates attention. Published versions are immutable
and cataloged. Every manifest and compiled snapshot records the complete ordered
set of resolved context-policy/binding versions and the resolution hash.

### 13.4 Context manifest

A context manifest is an immutable authorized selection:

- tenant, nullable case/task/run, execution, and principal/installation;
- complete ordered context-policy/binding version set, resolution hash, and
  token/byte budget;
- ordered item IDs and exact versions;
- every referenced resource type/ID, exact version or as-of watermark,
  valid/recorded time, and content hash;
- query/reference descriptors for bounded live retrieval, including required
  purpose and authorization predicate version;
- exclusions and redactions;
- manifest hash and creation time.

The manifest records **what was authorized and selected**, not final
model-specific rendering. It is immutable evidence, not a bearer capability.
Every live reference is reauthorized immediately before compilation and again
before provider/tool use when the operation crosses a trust boundary.

### 13.5 Compiled context snapshot

A compiled snapshot records **what was actually sent**:

- manifest and execution;
- rendered-input artifact and hash;
- template, compiler, model, and tokenizer versions;
- token and byte counts;
- redaction result;
- creation timestamp.

The SDK request `Context` envelope remains request metadata. It is not stored as
a substitute for context items, manifests, or snapshots.

### 13.6 Context precedence

Default precedence is:

1. current typed domain state and case projection;
2. effective deterministic policies and requirements;
3. current accepted decisions;
4. current authenticated user request or instruction;
5. immutable source evidence;
6. versioned operating instructions;
7. preferences;
8. summaries and conversations;
9. hypotheses.

A current user request may ask to change state or supersede a decision, but it is
not itself canonical truth and cannot bypass policy. The corresponding command
or new decision must be accepted before the projection changes.

Historical context mode reconstructs versions valid at a requested time or event
sequence. Hybrid mode includes historical evidence plus clearly labeled current
policy. The two must never be silently mixed.

Every tenant module declares whether and how each resource supports historical
versions: immutable row versions, bitemporal rows, event reducer, or snapshot
artifacts. Historical reconstruction fails explicitly with
`historical_version_unavailable` when an exact requested version cannot be
proved; it never substitutes a current mutable row.

### 13.7 Artifacts

`artifacts` is an evidence object containing:

- ID and tenant;
- media/type, immutable version, size, URI;
- content hash and optional signature;
- creator, source event, exact classification/retention profile versions, legal
  hold;
- publication/finalization state and timestamps.

Artifact bodies live in object storage. A new version receives a new immutable
artifact record. `artifact_links` associates versions with objects, cases,
tasks, runs, executions, events, decisions, actions, evaluations, and context
items. A run-linked artifact read requires a current `run_access_grant` plus
artifact classification, purpose, and retention authorization. Artifact-only
sharing cannot expose run status, event links, or sibling artifacts.

`artifact_upload_leases` is mutable fenced coordination state, not artifact
truth. It records scope/uploader, upload idempotency key, staging object key,
expected and finalized byte/hash commitments, status (`allocated`, `uploading`,
`finalized`, `consuming`, `committed`, `cleanup_claimed`, `deleted`, or
`failed`), fencing generation, expiry, current consumer command, and audit
timestamps. Allocate/extend/finalize/consume/cleanup transitions compare the
generation. Final artifact creation and transition to `committed` occur in the
same transaction; orphan cleanup follows Section 10.4 and can never claim
`consuming` or `committed`.

### 13.8 Communications

Communications are first-class case history, not merely transient messages.
`communications` contains:

- ID, tenant, case and related objects;
- direction, channel, participants, and external message/thread IDs;
- subject and body artifact;
- status: `draft`, `approved`, `sent`, `delivered`, `failed`, `received`;
- action and provider-attempt references;
- occurred/recorded timestamps and classification.

Sending is an external action. A `sent` projection requires provider evidence or
an explicit reconciled outcome. Draft content and sent content are separate
immutable artifact versions.

## 14. Waits, signals, attention, decisions, and handoffs

### 14.1 Wait conditions

`wait_conditions` contains:

- ID, tenant, nullable case/run/task/work;
- kind: `time`, `event`, `human`, `external_status`;
- status: `pending`, `satisfied`, `expired`, `cancelled`;
- due time or schema-validated match predicate;
- expected event/signal type and correlation keys;
- satisfaction event/decision;
- continuation work template and idempotency key;
- version and timestamps.

No active queue lease, process, or model invocation remains alive during a long
wait.

A wait must be attached to a case, run, task, or work item. Its copied
case/task/run tuple must satisfy the same parent rules as the originating work,
so a parked case-less run does not fabricate a case.

Expiry of a human approval wait never means approval. It produces an explicit
expired/escalated state and signal/attention item according to policy. Only an
authorized decision can satisfy an approval wait.

`schedules` defines versioned recurring wakeup policy, timezone, misfire
behavior, target template, validity, and deduplication key. `timers` represents
one durable due occurrence. The coordinator converts a due timer into one
idempotent continuation dispatch; vendor schedules are transport optimization,
not the canonical schedule.

### 14.2 Signals

A signal is structured deterministic feedback or an inbound condition. `signals`
contains:

- ID, tenant, source, immutable signal-type version, severity;
- recoverability: `automatic_retry`, `agent_replan`, `requires_user_input`,
  `requires_operator`, or `nonrecoverable`;
- related objects, case, task, attempt, execution, action, and event;
- normalized code and schema-validated details;
- source input hash, normalizer/version/configuration digest, and output hash;
- status and resolution event;
- optional superseded signal;
- timestamps.

`signal_types` and immutable `signal_type_versions` define namespaced identity,
input/output schemas, default severity/recoverability, owning normalizer, and
compatibility. Re-normalizing old source evidence creates a new superseding
signal; it never reinterprets or mutates the historical signal.

Signals do not replace events. The event records that a signal was observed;
the signal projection supports routing and resolution.

Sources include constraints, permission failures, policy evaluations, provider
errors, validation results, deadlines, schema checks, and external webhooks.

| Recoverability | Allowed controller response |
| --- | --- |
| `automatic_retry` | Retry under bounded attempt/backoff policy |
| `agent_replan` | Create revised plan/work without repeating unsafe effects |
| `requires_user_input` | Create input wait and attention request |
| `requires_operator` | Escalate to authorized operator/supervisor |
| `nonrecoverable` | Fail affected attempt/task or block case per policy |

The controller uses this mapping; agents do not parse raw PostgreSQL/provider
error strings to invent recovery behavior.

### 14.3 Attention and decisions

`attention_items` records a durable request for judgment with severity, owner,
due time, related objects, and resolution state.

`decisions` is append-only and records:

- decision type and outcome;
- deciding principal or policy;
- authority and policy version;
- considered evidence and alternatives;
- concise rationale;
- effective interval;
- superseded decision;
- source and resulting events.

No decision record contains hidden chain-of-thought. It contains the reviewable
rationale necessary for governance.

### 14.4 Handoffs

A handoff records transfer or delegation of responsibility:

- source and destination principal/agent/team/capability;
- case, run, task, work, and object scope;
- reason and expected result;
- evidence/context manifest;
- acceptance, rejection, expiry, and completion events.

Direct agent chat may exist as communication history, but durable objects,
handoffs, tasks, events, and evidence remain the coordination authority.

## 15. Preferences, objectives, requirements, policies, and invariants

### 15.1 Rule taxonomy

| Kind | Meaning | Enforcement |
| --- | --- | --- |
| Preference | Soft desired behavior | Included in authorized context; never grants authority |
| Objective | Outcome to optimize | Evaluated and scored |
| Requirement | Condition that must be satisfied | Deterministic validation before governed transition |
| Policy | Versioned authorization or governance rule | API/database policy engine |
| Invariant | Condition that must always hold | Constraint, trigger, or command function |
| Capability | Operation a principal/agent may perform | Grant checked at command time |
| Transition guard | Condition permitting a state transition | State-machine command |

Prompt instructions must not be used as the only enforcement mechanism for a
requirement, policy, invariant, permission, spending limit, approval, data
classification, or side-effect rule.

### 15.2 Preferences

`preferences` contains:

- ID, tenant, namespaced key, version;
- scope: tenant, organization, workspace, object, case type, case, run, task,
  agent definition, installation, immutable agent version, or communication
  channel;
- natural-language guidance and optional structured parameters;
- priority and conflict-resolution rule;
- validity interval and provenance;
- classification and status.

Preferences are selected into context with explicit provenance. They may guide
stochastic choices but cannot authorize a tool, suppress a policy, or override
canonical state.

### 15.3 Policies and requirements

`policy_versions` is immutable and contains:

- namespaced policy ID and version;
- rule kind and enforcement point;
- deterministic expression or signed evaluator reference;
- input/output schema;
- effect: `allow`, `deny`, `require_approval`, `require_evidence`,
  `require_compensation`, or `signal`;
- tests, checksum, publisher, validity, and status.

`policy_bindings` scopes policy versions to tenants, organizations, workspaces,
object types, case types, tools, actions, queues, or state machines.

`policy_evaluations` records input hashes, result, reasons/codes, evaluator
version, related objects/events, and time. Sensitive raw inputs remain artifact
references.

Policies must use a bounded expression language or signed evaluator. Runtime
clients cannot submit arbitrary SQL for privileged execution.

### 15.4 Conflict handling

Harder rules win over softer rules:

1. invariant;
2. security/capability policy;
3. transition guard and requirement;
4. approved objective;
5. preference.

Resolution is deterministic:

1. collect every valid binding for the operation and record its version;
2. apply platform security, tenant isolation, legal hold, and protected-schema
   rules as non-overridable;
3. within each hard-rule level, any `deny` overrides every ordinary `allow`;
4. union compatible obligations (`require_approval`, `require_evidence`,
   `require_compensation`) and emit every deduplicated `signal` effect;
5. use scope specificity and versioned priority only to select among conflicting
   non-security values or an exception path explicitly authorized by the policy
   being narrowed;
6. fail closed and create attention for any unresolved hard-rule conflict.

A narrower allow therefore cannot silently cancel a broader deny. Objectives and
preferences are considered only after all hard rules pass.

Every governed case, run, task, work item, action, and module-defined lifecycle
records the exact state-machine and policy versions used for accepted
transitions.

## 16. State machines

### 16.1 Purpose

State machines define the deterministic control envelope, not agent cognition.
They state which transitions are legal and which policies, capabilities,
evidence, or approvals are required. An agent may choose or propose among allowed
actions; it cannot invent a forbidden transition.

### 16.2 Schema

`state_machines` and immutable `state_machine_versions` define:

- namespaced identity and version;
- subject object types;
- initial and terminal states;
- state definitions;
- allowed transitions;
- capability and policy requirements;
- deterministic transition guards;
- timeout and escalation behavior;
- event type emitted for each accepted transition;
- checksum, status, and compatibility.

`state_machine_bindings` associates a version with a case type, task kind, work
kind, action type, schema-change workflow, or tenant-domain object type.

Typed rows retain their current state. `state_machine_instances` is used only
for module-defined objects that do not already have a dedicated projection
table.

### 16.3 Transition command

Every transition:

1. establishes authenticated tenant/principal/attempt context;
2. locks or compare-and-sets the subject version;
3. loads the pinned state-machine and policy versions;
4. validates source state, capability, guard, evidence, and idempotency;
5. updates the projection;
6. appends the immutable transition event and stream position;
7. creates signals, waits, actions, or outbox entries;
8. commits atomically.

General workflow-language design is not required. State machines remain a
bounded lifecycle and authorization mechanism.

## 17. Safe external actions

### 17.1 Action identity

An action is a first-class control object representing one intended external
effect. `actions` is the mutable lifecycle projection and contains:

- ID, tenant, nullable case/task/run, and subject objects;
- namespaced action type and risk class;
- immutable intent ID;
- status and current action-attempt ID;
- exact state-machine version;
- optional `compensates_action_id` linking a separately authorized new action;
- prepared-by principal/attempt/execution;
- version and timestamps.

The case/task/run tuple is inherited from the preparing attempt when worker-
originated and obeys the work parent invariants. Case-less run actions are
allowed; task implies case; no action gains authority merely from a run link.

`action_intents` is one immutable record per action and contains:

- exact tool version, provider operation, credential/account binding, and action
  type;
- schema-validated intent artifact and canonical hash;
- preallocated provider/client request key and idempotency key;
- required capability, policy, approval, and separation-of-duty references;
- reconciliation, timeout, and compensation policy;
- preparer attribution and creation event.

Runtime roles cannot update action intent fields. Changing intent creates a new
action.

`(tenant_id, provider, credential_account_id, provider_operation,
idempotency_key)` is unique. This scope deduplicates the external effect across
different principals and executions, not merely across API retries by one
principal.

`action_provider_operations` binds the external effect identity to the action,
not to one transient attempt:

- ID, tenant, action and immutable intent;
- provider, credential/account binding, operation, and preallocated
  request/idempotency key;
- nullable provider-issued operation ID, set at most once;
- current observed provider state, version, and reconciliation timestamps.

Exactly one provider operation exists per action; retries and reconciliation
reuse it, while compensation is a new action. A tenant/action/intent-preserving
composite foreign key requires the operation to reference that action's
immutable intent. Provider, account, operation, request key, and idempotency key
are covered by the same composite key, so duplicated columns cannot disagree
with the intent.

The preallocated identity tuple and every non-null provider-issued identity are
unique in their provider/account scope. Dispatch, callback, and reconciliation
attempts reference this operation many-to-one.

### 17.2 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> prepared
    prepared --> awaiting_approval
    prepared --> approved
    prepared --> cancelled
    prepared --> expired
    awaiting_approval --> approved
    awaiting_approval --> rejected
    awaiting_approval --> cancelled
    awaiting_approval --> expired
    approved --> dispatching
    approved --> cancelled
    approved --> expired
    dispatching --> succeeded
    dispatching --> failed
    dispatching --> unknown
    unknown --> reconciliation_required
    reconciliation_required --> succeeded: reconcile
    reconciliation_required --> failed: reconcile
    reconciliation_required --> approved: proved not applied + retry authorized
    reconciliation_required --> unknown: still ambiguous
    succeeded --> compensating
    compensating --> compensated
    compensating --> compensation_failed
```

### 17.3 Intent-before-effect protocol

1. Validate capability, risk, policy, state, and input.
2. Persist immutable action intent and idempotency key.
3. Obtain required approval.
4. Revalidate current capability, tool grant, credential/account binding,
   policy, approval, and subject state.
5. Create a fenced `action_attempt`, set the current-attempt pointer, and mark
   `dispatching`.
6. Commit before the provider call.
7. Perform the external call.
8. Record provider request/response evidence and result.
9. On timeout after possible dispatch, mark `unknown`.
10. Begin a separately fenced reconciliation attempt, transition to
    `reconciliation_required`, and inspect provider state.
11. Reconcile provider state before retrying a non-idempotent effect. Only a
    `not_applied` result plus current retry authorization returns the same action
    to `approved`; the next dispatch creates a new fenced attempt and reuses the
    same provider-operation/idempotency identity.
12. Compensate only through a separately authorized action.

`action_attempts` records:

- tenant, action, unique attempt number, kind (`dispatch` or `reconcile`);
- claimant, origin work attempt/execution, hashed one-time action token, and
  fencing generation;
- dispatch deadline and lease expiry;
- `action_provider_operation_id`;
- request/response artifact hashes, dispatch/response times, status, error, and
  reconciliation evidence;
- for reconcile attempts, outcome: `applied_succeeded`, `applied_failed`,
  `not_applied`, or `still_ambiguous`.

Unique: `(tenant_id, action_id, attempt_no)`.
A composite foreign key on
`(tenant_id, action_id, action_provider_operation_id)` requires every attempt's
provider operation to belong to the same action.

Every result, failure, `unknown`, and reconciliation command requires the current
action-attempt token and rechecks the action's current-attempt pointer when the
caller is a worker or reconciler.

A signed provider callback enters through the inbox service and resolves exactly
one `action_provider_operations` row. The handler deduplicates the callback,
locks the provider operation and action, appends immutable evidence, and applies
deterministic result precedence against whatever attempt is currently active.
A delayed callback from the dispatch may settle an action while a reconciliation
attempt is current; that attempt is atomically marked superseded/completed by
external evidence. Matching callbacks after terminal settlement are recorded as
duplicates; conflicting callbacks create attention and cannot silently rewrite
the result. The callback uses its own service authority and does not fabricate
an attempt token.

`cancel_action` may cancel or expire only an action that has not begun provider
dispatch. Case cancellation atomically cancels such actions. A `dispatching`
action that receives cancellation cannot be declared cancelled: it becomes
`unknown` unless provider evidence proves a terminal result, then follows
reconciliation or an independently authorized provider-cancellation/
compensation action.

Compensation never mutates the original intent or reuses its provider operation.
Only one nonterminal compensation action may target an original action; this is
enforced by a partial unique constraint on `(tenant_id,
compensates_action_id)`. A terminal pre-dispatch compensation may be superseded
by a new authorized compensation action with an explicit supersession link.

Preparing or rejecting a compensation leaves the original `succeeded`.
Beginning the linked compensation's provider dispatch atomically advances the
original to `compensating`. Linked success advances it to `compensated`; a
proved terminal dispatch failure advances it to `compensation_failed`; an
ambiguous linked effect keeps it `compensating` and requires reconciliation.
Cancellation/expiry before dispatch requires an explicit waiver decision or a
superseding compensation and creates attention while the original remains
`succeeded`. These projections advance only from accepted events about the
linked compensation action.

Neither PostgreSQL nor `pg-boss` makes arbitrary external effects exactly once.
AgentDb provides durable intent, idempotency, ambiguity, reconciliation, and
compensation.

### 17.4 Tool and secret handling

`tools`, immutable `tool_versions`, `capabilities`, and
`installation_tool_grants` record:

- exact operation manifests and schemas;
- risk and side-effect class;
- idempotency and reconciliation support;
- secret-handle requirements;
- policy and approval requirements;
- scoped grant, validity, quota, and revocation.

Secrets live in a secret manager or encrypted credential service. AgentDb stores
opaque handles and metadata, never ordinary plaintext tool tokens.

## 18. Semantic catalog, modules, and schema evolution

### 18.1 Semantic catalog

Agents must not discover an entire database by repeatedly querying raw
`information_schema`. AgentDb maintains a versioned, agent-readable semantic
catalog synchronized with installed schemas.

`schema_catalog` records approved schemas, tables, views, materialized views,
functions, and object types:

- physical qualified name and stable semantic ID;
- owning tenant/module and version;
- business purpose and authoritative/derived classification;
- mutability class;
- object-registration policy;
- access and retention classification;
- expected row scale and query guidance;
- status, checksum, and timestamps.

`column_catalog` records:

- stable column semantic ID;
- data type, nullability, units, format, and sensitivity;
- business meaning, examples, and quality rules;
- natural-key and relationship semantics;
- whether safe for context, search, export, or aggregation;
- deprecation and replacement metadata.

`relationship_catalog`, `event_type_catalog`, `signal_type_catalog`,
`policy_catalog`, and `module_catalog` expose corresponding versioned semantics.
These names are catalog views over the authoritative relationship, event type,
signal type, policy, and module tables; they are not duplicate writable stores.

Catalog records combine introspected facts with reviewed semantic annotations.
They are refreshed and validated in the same migration workflow that changes the
schema. An upgrade is not complete while physical schema and semantic catalog
disagree.

The catalog service exposes one bounded, versioned **catalog bundle** for a
tenant/workspace/module scope. It returns the relevant objects, tables, columns,
relationships, event/signal types, commands, policies, examples, checksums, and
compatibility versions in one artifact/reference. Agents must not require
hundreds of metadata round trips to understand an authorized domain.

### 18.2 Reusable tenant modules

A tenant module is a signed, immutable, versioned bundle containing:

- SQL migrations and checksums;
- object, table, column, relationship, event, signal, state-machine, and policy
  catalog entries;
- command/query functions and OpenAPI adapters;
- seed/reference data;
- validation and migration tests;
- compatibility and retention metadata;
- optional context and UI descriptors.

The maintained starter library should include:

- shared identity, organization, party, contact, and address foundations;
- optional product/catalog, order, invoicing/payment, project/deliverable, and
  shipment/fulfilment modules;
- at least one complete case domain such as procurement or service operations.

These are reusable installable modules, not one mandatory universal CRM schema.
No tenant receives a module it did not explicitly install.

### 18.3 Tenant-domain modeling norms

Tenant modules must:

- use typed columns, primary keys, natural-key uniqueness, foreign keys, and
  deterministic constraints for important business state;
- use `objects` only for first-class identity, never as a substitute for typed
  tables;
- include direct `tenant_id` on shared/cross-schema references;
- represent monetary values with amount and currency;
- represent effective and recorded time separately where the domain requires
  bitemporal meaning;
- declare and implement the historical-version strategy for every
  context-addressable first-class object;
- use explicit status/lifecycle fields and versioned transition contracts;
- document tables and columns in the semantic catalog;
- treat soft deletion as a domain/retention decision rather than a universal
  default;
- keep analytical denormalization in derived views/tables;
- bound, validate, and document every JSONB extension.

SQL and query contracts also follow these norms:

- every query has an explicit tenant and authorization scope;
- keyset pagination is the default for mutable/high-volume collections;
- `OFFSET` pagination is limited to bounded administrative views;
- request paths prohibit unbounded scans and declare time/row/byte budgets;
- cursors contain a stable sort tuple and version, not opaque mutable state;
- typed set operations and prepared statements replace per-row loops;
- query examples and indexes are cataloged with the read contract.

Views expose stable read contracts. Materialized views are derived and carry
refresh status. Partitioning is introduced from measured volume and retention
needs, not by default.

### 18.4 Reference sets

`reference_sets` and immutable `reference_values` provide versioned controlled
vocabularies with stable keys, labels, validity, provenance, tenant override
policy, and replacement links. Domain foreign keys reference stable values;
free-text labels do not become authorization or lifecycle keys.

### 18.5 Mutability classes

Every cataloged schema object has one mutability class:

| Class | Meaning | Change authority |
| --- | --- | --- |
| `protected` | AgentDb identity, security, event, work, action, and audit structures | Signed platform migration only |
| `module_managed` | Installed reusable tenant module | Signed module migration |
| `governed` | Tenant-owned persistent extension | Approved schema-change workflow |
| `scratch` | Isolated, temporary experiment | Scoped agent capability with quota and TTL |
| `derived` | Rebuildable analytics/projection | Analytics builder under policy |

Runtime agents cannot execute DDL against protected, module-managed, governed,
or derived production schemas.

### 18.6 Governed schema-change workflow

AgentDb supports agent-proposed schema evolution without granting runtime DDL.

An agent is always in one explicit mode:

- **execution mode** may read cataloged data and invoke approved commands but
  cannot propose or run DDL;
- **schema-planning mode** may create proposal artifacts and validation
  requests but has no production DDL or business-action capability.

Mode changes require a new execution/grant and are recorded as events.

Core records:

- `schema_change_requests`;
- immutable `schema_change_revisions`;
- ordered `schema_change_operations`;
- `schema_validation_runs` and findings;
- approvals/decisions;
- `schema_migration_runs`;
- rollback/recovery plans;
- catalog refresh and verification results.

Every immutable revision is bound to:

- `base_schema_snapshot_id`, applied-migration watermark, and component-version
  set;
- physical schema and semantic-catalog checksums;
- installed module/dependency versions;
- representative data/statistics snapshot;
- compatibility target set.

Approval is valid only for that base. The executor compare-and-sets the base
version immediately before applying. Any drift invalidates validation and
approval and requires a rebased revision.

Workflow:

1. A principal or agent creates a request describing the business need.
2. A revision provides typed operations, forward plan, data migration,
   validation, compatibility, retention, and recovery plan.
3. A scratch or isolated validation environment is provisioned.
4. The database judge performs deterministic safety, semantic compatibility,
   and operational-impact checks.
5. Tests run against representative and golden cases.
6. Required human/policy approvals are recorded.
7. A restricted migration executor applies the immutable approved revision.
8. The semantic catalog refreshes and is compared with physical schema.
9. Post-migration validation runs.
10. Success or recovery is recorded as immutable governance events.

The runtime agent, database designer, judge, approver, and migration executor are
separate capabilities. No requester can grant itself migration authority.

### 18.7 Change risk

- **Class 1 — semantically safe additive:** nullable column or new isolated
  table; operational impact is scored separately.
- **Class 2 — constrained additive:** non-null data with backfill, new invariant,
  new object registration.
- **Class 3 — breaking:** rename, type change, contract removal, destructive
  backfill.
- **Class 4 — restricted:** security/RLS/ownership change, protected schema,
  unbounded dynamic SQL, extension, or destructive data operation.

Class 1 may receive policy approval after complete automated validation.
Classes 2–4 require progressively stronger review. Class 4 platform changes
remain signed release migrations rather than changes proposed by tenant runtime
principals.

An index is not automatically low risk merely because it is semantically
additive. Validation estimates lock duration, scan/runtime, disk and WAL growth,
replication lag, and cancellation behavior. Large changes require an online
strategy, explicit resource thresholds, observation, and recovery plan.

Production migrations use expand/backfill/validate/contract. Forward fix or
restore is the recovery model; a nominal down migration is not proof of safe
rollback.

### 18.8 Capability profiles and executable authority

Every release publishes a signed capability profile and checksummed manifest.
The baseline profile includes protected `core` migrations and security,
tenant/principal identity, selective objects, the generic event/stream
foundation, publication/installation/deployment/pool identity, runs and grants,
admission/budget/occupancy reservations, run-only work, dispatch, fenced
attempts and executions, basic artifacts/context manifests, and the
`/v1/queries`/`/v1/runs/*` vertical.

Production event hashes and external stream anchoring are mandatory baseline
integrity requirements. Local/test profiles may disable external anchoring only
while reporting reduced assurance through health and verification commands.

The semantic catalog needed to describe installed baseline structures is
required. Advanced schema-governance automation, optional domain modules,
ingestion/analytics/learning, graph, vector, text-to-SQL, and full context-policy
composition are target capabilities, not baseline release blockers. Their
architectural authority and isolation rules remain here, but their exact
physical tables, commands, and APIs become normative only when a signed
capability-profile version accepts them. Before acceptance, migrations do not
create unaccepted physical tables and affected APIs return
`capability_not_installed`.

Signed platform and module migrations may create objects only in `core`, the
applicable `tenant_t_<opaque>` schema, or an explicitly declared
scratch/derived namespace. Applied migration truth lives in
`schema_migrations`; compatibility truth lives in `component_versions`.
Generated schema snapshots, OpenAPI, and SDK fixtures are release artifacts and
must agree with the accepted profile and this semantic specification.

## 19. Ingestion, staging, analytics, evaluation, and learning

### 19.1 Ingestion

Raw external data must be accepted without pretending it already satisfies the
canonical business schema.

`ingestion_sources`, `import_batches`, and `import_records` record:

- source identity, schema/version, and authorization;
- batch ID, checksum, time range, status, and idempotency key;
- immutable raw-record artifact or bounded payload;
- source natural key and source event ID;
- validation/transformation result;
- canonical object/event mappings;
- rejection/quarantine reason and signals;
- counts and reconciliation totals.

Workflow:

1. record batch intent;
2. persist raw evidence;
3. validate and normalize;
4. resolve natural identity;
5. create or update typed domain objects through commands;
6. append events and provenance;
7. reconcile source, accepted, rejected, and duplicate counts;
8. retain or expire raw material by policy.

Malformed data is quarantined, not silently coerced. Large files remain in
object storage. Ingestion is idempotent.

### 19.2 Derived analytics

Transactional schemas remain normalized and authoritative. Derived schemas may
contain:

- process-mining projections;
- case, task, agent, action, and evaluation metrics;
- materialized views and feature datasets;
- full-text or vector indexes;
- quality and anomaly summaries.

Derived data:

- carries source version/watermark and build lineage;
- is rebuildable from canonical data and evidence;
- cannot write transactional truth;
- is clearly marked stale when refresh fails;
- follows tenant, classification, retention, and export policy.

Graph or search systems are optional projections. PostgreSQL remains the
canonical identity and integrity system.

### 19.3 Evaluations

`evaluations` is an evidence object containing:

- target object/case/task/execution/action/artifact and exact version;
- evaluation type and versioned evaluator;
- deterministic and/or model-based method;
- criteria, scores, verdict, and confidence;
- evidence artifact links;
- evaluator agent/model/policy versions;
- status, finalization, supersession, and timestamps.

Evaluation levels include component, task, workflow, and complete case. Case
evaluation is the production outcome measure; a correct model response does not
prove that the complete case succeeded.

Finalized evaluations are immutable. A reevaluation creates a new record and
links the prior version.

### 19.4 Learnings

`learnings` stores reviewable improvement proposals derived from repeated
evidence:

- scope and affected object/case/task/tool/agent/policy/module types;
- hypothesis and supporting evaluations/events;
- confidence, expected benefit, and risk;
- proposed preference, policy, tool, prompt, schema, or process change;
- validation plan and golden-case set;
- status: `proposed`, `review_required`, `accepted`, `rejected`, `superseded`,
  `experimenting`, `experiment_failed`, `rollout_pending`, `rolling_out`,
  `rollout_paused`, `rollout_failed`, or `rolled_out`.

Review moves a proposal to `review_required`; an authorized decision accepts,
rejects, or supersedes it. Allowed post-acceptance transitions are:

- `accepted → experimenting | rollout_pending`;
- `experimenting → rollout_pending | experiment_failed`;
- `experiment_failed → review_required | rejected | superseded`;
- `rollout_pending → rolling_out`;
- `rolling_out → rollout_paused | rollout_failed | rolled_out`;
- `rollout_paused → rolling_out | rollout_failed`;
- `rollout_failed → review_required | superseded`.

Only a successful governed experiment/validation may reach `rollout_pending`
where policy requires one. Every failed experiment/rollout records an evaluation
and signal; it cannot silently mark success.

A learning never silently changes production behavior. Accepted learnings create
separate versioned changes through the appropriate policy, agent-version,
module, or schema-governance workflow.

Learning lifecycle changes emit namespaced signals/events:

- `learning.proposed`, `learning.review_required`, and
  `learning.experiment_requested`;
- `learning.accepted`, `learning.rejected`, and `learning.superseded`;
- `learning.experiment_started`, `learning.experiment_completed`, and
  `learning.experiment_failed`;
- `learning.rollout_ready`, `learning.rollout_started`,
  `learning.rollout_paused`, `learning.rollout_resumed`,
  `learning.rollout_failed`, and `learning.rollout_completed`.

Each carries the learning ID, source evaluation set, affected versioned
resources, and correlation/causation IDs. A resulting
proposal/experiment/rollout ID is required only for a transition that creates or
targets one. Duplicate delivery is idempotent. These signals route governed
follow-up; they do not directly mutate prompts, tools, policies, schemas, or
modules.

### 19.5 Golden cases

Golden case datasets include initial state, inbound events, documents, expected
tasks and decisions, failures, actions, communications, and final outcomes.
They are used to compare agent, model, tool, policy, state-machine, and schema
versions end to end.

## 20. Canonical logical schema

This section is the authoritative logical inventory for every accepted
capability profile. Detailed columns described earlier are part of the logical
contract. Baseline-profile families are mandatory. A family explicitly marked
profile-gated defines target semantics and boundaries, but its exact physical
tables/commands become normative only when that capability profile is accepted.
Implementations may add internal columns but may not remove an accepted
identity, invariant, or relationship.

### 20.1 Common conventions

- Canonical IDs are PostgreSQL-generated UUIDs.
- All timestamps are `timestamptz` in UTC.
- Mutable projections have `version bigint`, `created_at`, and `updated_at`.
- Tenant rows carry `tenant_id` directly.
- Cross-tenant accidents are prevented with composite foreign keys containing
  `tenant_id`.
- State values use text plus check/catalog constraints for additive evolution.
- Natural keys are explicitly unique inside their tenant/source scope.
- JSONB is bounded and schema-validated.
- Large bodies are artifacts.
- Business closure uses state; evidence is not cascade-deleted.
- Platform rows and tenant rows use explicit scope; a fabricated system tenant
  is prohibited.
- Every always-object-backed subtype has a tenant/type/class-preserving
  composite foreign key to `objects`.
- Stable type identities and immutable published versions are separate tables.

### 20.2 Relationship spine

```mermaid
erDiagram
    PUBLISHERS ||--o{ AGENT_DEFINITIONS : owns
    AGENT_DEFINITIONS ||--o{ AGENT_VERSIONS : publishes
    AGENT_DEFINITIONS ||--o{ AGENT_INSTALLATIONS : installed_as
    AGENT_VERSIONS ||--o{ AGENT_DEPLOYMENT_POOLS : pins
    AGENT_INSTALLATIONS ||--o{ AGENT_DEPLOYMENTS : deploys
    AGENT_DEPLOYMENT_POOLS ||--o{ AGENT_DEPLOYMENTS : serves
    AGENT_DEPLOYMENT_POOLS ||--o{ POOL_WORKER_IDENTITIES : authenticates
    TENANTS ||--o{ ORGANIZATIONS : contains
    TENANTS ||--o{ WORKSPACES : contains
    TENANTS ||--o{ PRINCIPALS : contains
    TENANTS ||--o{ AGENT_INSTALLATIONS : owns
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
    WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : has
    TENANTS ||--o{ OBJECTS : owns
    OBJECT_TYPES ||--o{ OBJECTS : types
    OBJECTS ||--o{ OBJECT_RELATIONSHIPS : source
    OBJECTS ||--o{ OBJECT_RELATIONSHIPS : target
    OBJECTS ||--o{ EVENT_OBJECTS : attributed
    EVENTS ||--o{ EVENT_OBJECTS : concerns
    OBJECTS ||--o| CASES : extends
    OBJECTS ||--o| RUNS : extends
    CASE_TYPES ||--o{ CASES : types
    CASES ||--o{ CASE_STATE_VERSIONS : snapshots
    CASE_STATE_VERSIONS ||--o{ CASE_STATE_FACTS : provenance
    CASES ||--o{ CASE_EVENT_STREAM : orders
    EVENTS ||--o{ CASE_EVENT_STREAM : positions
    RUNS ||--o{ RUN_EVENT_STREAM : orders
    EVENTS ||--o{ RUN_EVENT_STREAM : positions
    RUNS ||--o{ RUN_ACCESS_GRANTS : authorizes
    PRINCIPALS ||--o{ RUN_ACCESS_GRANTS : receives
    RUNS ||--o{ USAGE_RESERVATIONS : reserves
    RUNS ||--o{ ACTIVE_RUN_RESERVATIONS : occupies
    CASES ||--o{ TASKS : contains
    TASKS ||--o{ WORK_ITEMS : dispatches
    RUNS ||--o{ WORK_ITEMS : orchestrates
    WORK_ITEMS ||--o{ WORK_ATTEMPTS : attempts
    WORK_ITEMS ||--o{ QUEUE_DISPATCHES : transports
    POOL_WORKER_IDENTITIES ||--o{ WORK_ATTEMPTS : claims
    WORK_ATTEMPTS ||--o{ EXECUTIONS : runs
    EXECUTIONS ||--o{ EXECUTION_EVENT_STREAM : orders
    EVENTS ||--o{ EXECUTION_EVENT_STREAM : positions
    EVENTS ||--o{ TENANT_AUDIT_STREAM : tenant_audit
    EVENTS ||--o{ PLATFORM_AUDIT_STREAM : platform_audit
    CASES ||--o{ ACTIONS : intends
    RUNS ||--o{ ACTIONS : intends
    ACTIONS ||--o{ ACTION_ATTEMPTS : performs
    CASES ||--o{ WAIT_CONDITIONS : waits
    RUNS ||--o{ WAIT_CONDITIONS : waits
    CASES ||--o{ ATTENTION_ITEMS : escalates
    ATTENTION_ITEMS ||--o{ DECISIONS : resolves
```

### 20.3 Platform and identity tables

| Table | Purpose |
| --- | --- |
| `schema_migrations` | Immutable applied migration and checksum ledger |
| `component_versions` | Product/schema/API/queue/OpenAPI/SDK compatibility |
| `platform_authorities` | Signed AgentDb release/type-catalog owners |
| `tenants` | Isolation and ownership boundary |
| `organizations` | Business hierarchy inside a tenant |
| `workspaces` | Collaboration/domain scopes |
| `principals` | Users, agents, and services |
| `tenant_memberships` | Tenant role and lifecycle |
| `organization_memberships` | Organization-scoped role |
| `workspace_memberships` | Workspace-scoped role |
| `teams`, `team_memberships` | Group assignment |
| `publishers` | Governed platform publication identities and signing authority |
| `agent_definitions` | Stable `(publisher_id, stable_key)` publishable identity |
| `agent_versions` | Global immutable executable/manifest versions |
| `agent_installations` | Tenant definition/version/principal binding |
| `agent_deployments` | Installation-bound tenant execution routes |
| `agent_deployment_pools` | Shared platform capacity pinned to definition/version |
| `pool_worker_identities` | Non-tenant shared-worker authentication |
| `external_identity_bindings` | Revisioned accepted identity mappings |
| `entitlement_snapshots` | Immutable accepted operational entitlement revisions |
| `quota_policy_snapshots` | Immutable accepted quota/admission policy revisions |
| `resource_refs` | External-to-canonical identity mapping |
| `capabilities` | Namespaced operation capabilities |
| `capability_grants` | Scoped principal/installation authority |
| `tools`, `tool_versions` | Tool identity and immutable manifests |
| `installation_tool_grants` | Scoped, versioned installation tool authority |
| `access_requests` | Purpose-bound requests for additional authority |
| `temporary_grants` | Approved expiring least-privilege grants |

### 20.4 Object and case tables

| Table | Purpose |
| --- | --- |
| `object_types`, `object_type_versions` | Stable identity and immutable first-class object semantics |
| `objects` | Common identity and governance envelope |
| `object_relationship_types` | Allowed relationship semantics |
| `object_relationships` | Temporal object graph |
| `case_types`, `case_type_versions` | Stable case identity and immutable state/lifecycle/completion contract |
| `cases` | Current case projection |
| `case_participants` | Normalized actors and roles |
| `case_role_permissions` | Versioned role-operation map |
| `case_access_grants` | Bounded case/field/evidence access |
| `object_access_grants` | Bounded non-case, non-run object access |
| `case_state_versions` | Immutable case snapshots |
| `case_state_facts` | Immutable subordinate path-level state provenance |
| `case_intakes` | Durable accepted pre-case item |
| `case_resolution_candidates` | Immutable resolver proposals and decisions |
| `runs` | Object-backed asynchronous orchestration projection |
| `run_access_grants` | Exclusive principal-scoped run ACL |

### 20.5 Event, trace, and audit tables

| Table | Purpose |
| --- | --- |
| `event_types`, `event_type_versions` | Stable namespaced type and immutable schema versions |
| `events` | Immutable event envelope |
| `event_objects` | Immutable multi-object attribution assertions |
| `event_attribution_heads` | Effective attribution-chain projection |
| `event_relationships` | Non-causal/derived event relationships |
| `case_event_stream` | Authoritative per-case ordering/hash chain |
| `run_event_stream` | Authoritative per-run ordering/hash chain |
| `execution_event_stream` | Authoritative per-execution ordering/hash chain |
| `tenant_audit_stream` | Tenant security/governance ordering/hash chain |
| `platform_audit_stream` | Platform publication/security/governance ordering/hash chain |
| `event_stream_heads` | Deterministic sequence/hash allocation projection |
| `event_publishers`, `event_agent_definitions`, `event_agent_versions` | Typed platform publication attribution |
| `event_deployment_pools`, `event_pool_workers` | Typed platform pool/worker attribution |
| `execution_steps` | Queryable ordered execution projection |
| `model_call_intents` | Immutable provider/model request and budget idempotency identity |
| `model_calls` | Normalized model-call projection |
| `tool_calls` | Normalized tool-call projection |
| `audit_events` | Immutable security/administration ledger |
| `integrity_anchors` | External hash-chain anchors and verification |

### 20.6 Work and execution tables

| Table | Purpose |
| --- | --- |
| `tasks` | Durable case objectives |
| `task_assignments` | Normalized multi-actor assignment history |
| `task_dependencies` | Typed dependency graph |
| `work_items` | Semantic dispatchable work |
| `queue_dispatches` | Vendor transport mappings |
| `work_attempts` | Fenced claimed efforts |
| `executions` | Agent-loop run projection |
| `sessions` | Optional conversational continuity |
| `checkpoints` | Immutable resumable-state records |
| `schedules` | Versioned recurrence definitions |
| `timers` | Durable one-time wakeups |
| `queue_watermarks` | Tenant-scoped optimistic cursors |
| `usage_records` | Append-only metering and spend evidence |
| `usage_reservations` | Atomic quota-window commitments |
| `active_run_reservations` | Independent concurrent-run occupancy |
| `model_call_budget_reservations` | Token/cost commitments per model-call intent |

### 20.7 Context, evidence, and collaboration tables

| Table | Purpose |
| --- | --- |
| `context_items` | Durable versioned context units |
| `context_links` | Typed context relationships |
| `context_policies`, `context_policy_versions` | Versioned selection/ranking/redaction/budget contracts |
| `context_policy_bindings` | Scoped primary/mandatory context-policy selection |
| `context_manifests` | Immutable authorized selections |
| `context_manifest_items` | Ordered exact item versions |
| `compiled_context_snapshots` | Exact rendered model/tool inputs |
| `artifact_upload_leases` | Fenced staging/consumption/orphan-cleanup coordination |
| `artifacts` | Immutable external content metadata |
| `artifact_links` | Evidence relationships |
| `communications` | Structured inbound/outbound case history |
| `wait_conditions` | Durable waits |
| `signal_types`, `signal_type_versions` | Versioned normalization contracts |
| `signals` | Structured deterministic feedback |
| `attention_items` | Requests for judgment |
| `decisions` | Immutable governed decisions |
| `handoffs` | Responsibility transfer |
| `proposals`, `proposal_versions`, `proposal_operations` | Version-bound multi-agent change proposals |
| `evaluations` | Versioned evidence-based assessment |
| `learnings` | Governed improvement proposals |

### 20.8 Rule and lifecycle tables

| Table | Purpose |
| --- | --- |
| `preferences` | Soft versioned guidance |
| `preference_bindings` | Preference scope |
| `policies`, `policy_versions` | Stable identity and immutable rules |
| `policy_bindings` | Policy scope |
| `policy_evaluations` | Reproducible deterministic results |
| `classification_profiles`, `classification_profile_versions` | Versioned data-handling rules |
| `retention_profiles`, `retention_profile_versions` | Versioned retention/legal-hold rules |
| `state_machines`, `state_machine_versions` | Lifecycle definitions |
| `state_machine_states` | States per immutable version |
| `state_machine_transitions` | Allowed guarded transitions |
| `state_machine_bindings` | Subject lifecycle selection |
| `state_machine_instances` | Module-defined current projections when needed |

### 20.9 Action and integration tables

| Table | Purpose |
| --- | --- |
| `actions` | External-effect identity and current lifecycle projection |
| `action_intents` | Immutable provider/tool intent and safety contract |
| `action_provider_operations` | Stable external-effect/provider identity |
| `action_attempts` | Provider dispatch/reconciliation attempts |
| `inbox_messages` | Inbound deduplication |
| `outbox_messages` | Transactional publication |
| `idempotency_records` | API command retry results |
| `maintenance_claims` | Fenced bounded coordinator work |
| `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |

### 20.10 Catalog and profile-gated schema-governance tables

The baseline includes catalog records sufficient to describe installed
structures and signed baseline modules. The generalized request/revision/judge/
executor physical family is profile-gated.

| Table | Purpose |
| --- | --- |
| `modules`, `module_versions`, `tenant_modules` | Installed signed modules |
| `reference_sets`, `reference_values` | Versioned controlled vocabularies |
| `schema_catalog` | Agent-facing schema semantics |
| `column_catalog` | Agent-facing field semantics |
| `relationship_catalog` | Typed relational semantics |
| `schema_change_requests` | Business need and lifecycle |
| `schema_change_revisions` | Immutable proposed designs |
| `schema_change_operations` | Ordered typed operations |
| `schema_validation_runs` | Judge/test results |
| `schema_migration_runs` | Restricted executor history |
| `scratch_environments` | Isolated temporary experiments |

### 20.11 Profile-gated ingestion and derived-data tables

These logical identities become physical compatibility commitments only when
the ingestion/analytics capability profile is accepted.

| Table | Purpose |
| --- | --- |
| `ingestion_sources` | Authorized source contracts |
| `import_batches` | Idempotent ingestion units |
| `import_records` | Raw-to-canonical reconciliation |
| `derived_datasets` | Versioned analytical definitions |
| `dataset_builds` | Watermark, lineage, and refresh status |

## 21. Transactions, concurrency, and command invariants

### 21.1 Request context

Every ordinary user, service, or installation command starts a transaction and
invokes:

```sql
core.begin_request(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_request_id uuid,
  p_correlation_id uuid,
  p_attempt_id uuid DEFAULT NULL,
  p_attempt_token text DEFAULT NULL
)
```

It derives and validates active tenant, principal, membership, installation, and
optional attempt, then sets transaction-local tenant, authenticated/effective
principal, request, correlation, attempt, and fencing context. Caller-supplied
context that disagrees with canonical identity fails closed.

A pool worker uses a separate platform path. The API authenticates its
`pool_worker_identity` and calls `begin_pool_worker_claim` without tenant or
tenant principal. `claim_pool_work` derives tenant, installation, deployment,
pool/version, work, attempt, and effective installation principal while locking
canonical routing. Subsequent writes call `begin_attempt_context` with the
attempt token and authenticated worker; the function reloads every bound value
from the attempt and sets transaction-local context. Neither function accepts a
caller-selected tenant. Missing, stale, mismatched, or revoked context fails
closed.

### 21.2 Optimistic and serialized updates

- Mutable resources use expected `version` compare-and-set.
- Task graph changes and multi-row case transitions take a transaction-scoped
  advisory lock keyed by case.
- Every event stream head is acquired only through the sorted canonical append
  algorithm, including single-stream commands.
- Attempt settlement locks attempt and work item.
- Action dispatch locks action and validates current status.
- Organization and task graph updates detect cycles under an appropriate lock.
- Schema migration uses tenant/module advisory locks and immutable checksums.

Every multi-resource command acquires locks in this global order:

1. idempotency/admission key and applicable artifact-upload lease;
2. authenticated tenant/principal or pool-worker identity;
3. definition, installation, deployment, pool, and version parents;
4. entitlement, quota, budget, and occupancy buckets in stable scope order;
5. lifecycle roots—case, run, and action—sorted by type then UUID;
6. task, work, attempt, execution, and provider-operation children;
7. event streams sorted by
   `(scope_kind, tenant_id NULLS FIRST, stream_kind, stream_id)`;
8. outbox, timer, and reconciliation rows.

Commands skip absent classes but never acquire them in reverse. Query
acceptance, case transition, action dispatch, and multi-case event append must
prove this ordering under deadlock tests.

When concurrent commands target one version, one commits and the other receives
a structured conflict with the new version. The losing caller rereads and
rebases, withdraws, or raises attention. Arbitrary JSON patches are not
automatically merged.

Long-running or multi-agent planning uses explicit proposal artifacts:

- `proposals` is the mutable lifecycle envelope with status `draft`,
  `submitted`, `revision_requested`, `accepted`, `rejected`, `withdrawn`,
  `expired`, or `superseded`, and a current-version pointer;
- immutable `proposal_versions` record author, base object/case versions,
  affected resources, evidence, expected result, expiry, content hash, and
  superseded version;
- ordered `proposal_operations` belong to one immutable version and use
  cataloged typed command operations rather than arbitrary patches;
- a reviewer/supervisor accepts, rejects, requests revision, or selects among
  proposals through the same decision and command APIs;
- acceptance revalidates every base version, policy, capability, and invariant
  in one command and records the exact accepted proposal version;
- module-defined branch/merge is permitted only for immutable proposal state,
  never by merging live table snapshots or letting a supervisor write around
  normal commands.

A revision request never edits a submitted version. The author creates a new
version linked to the prior version and resubmits it; accepting/rejecting one
version atomically closes competing versions according to the proposal's
selection policy.

Supervisors are ordinary authorized principals or installations with explicit
roles and capabilities. They have no hidden database authority. Escalation produces an
attention item, decision, or handoff and remains fully attributable.

### 21.3 Command-event-outbox atomicity

Every accepted state-changing command atomically records:

1. immutable input/decision evidence where required;
2. new immutable version or attempt record;
3. current projection update;
4. event and every required stream position;
5. policy/signal/decision result;
6. outbox or timer records.

The database must never commit a business state transition and then perform a
best-effort queue send outside a durable outbox/dispatch protocol.

### 21.4 Query acceptance transaction

`accept_query` is the database command behind `POST /v1/queries`. Under one
transaction and the global lock order it creates only:

1. the idempotency result, raw request commitment, and accepted result
   commitment;
2. exact accepted identity, resolved installation/deployment/pool/version tuple,
   route-selection policy, entitlement, quota, pricing, exchange-rate, routing,
   and other policy versions;
3. usage-window and active-run occupancy reservations;
4. one object-backed run;
5. the submitter's initial `run_access_grant`;
6. one run-only work item (`run_id`, no task, optional case copied from the run)
   and preidentified queue dispatch;
7. generic events with required run and tenant-audit stream positions;
8. the durable queue-publication outbox message.

Before resolving a current route or policy, `accept_query` locks and reads the
idempotency record by authenticated scope, principal, operation, and key. The
raw request commitment covers caller-controlled semantic input/selection but
excludes server-derived routing and current policy state. An existing identical
request loads its previously accepted run and result without recreating or
re-resolving anything, even if installations, deployments, or policies changed
later. Before returning cached run identity, status, links, or result fields,
the API reauthorizes disclosure against the current `run_access_grants` row and
normal event/artifact projection policy. Revocation returns the ordinary
nonleaking `permission_denied` response while preserving the internal
idempotency record; restoring access may reveal the same original result. A
different raw request returns `idempotency_conflict`. Only a new key performs
route resolution and writes the resolved tuple/policy versions into the
immutable accepted result commitment.

It creates no production execution. Queue publication follows the committed
outbox. A production execution exists only after `claim_work` or
`claim_pool_work` creates a current fenced attempt. Historical imports create a
documented synthetic imported attempt.

### 21.5 Reservation and model-call admission

Run admission locks entitlement/quota, usage-window, budget, and occupancy
buckets in stable scope order, compares the immutable accepted snapshot, and
creates all required reservations atomically. Commit, release, expiry, and
reconciliation are idempotent state transitions with generic events and
append-only usage evidence.

Before provider dispatch, `reserve_model_call_budget` locks the run/installation
budget buckets, uses immutable model-call intent as its idempotency key, pins
provider/model/pricing/exchange-rate provenance, and reserves worst-case input,
output, and cost. `settle_model_call_budget` commits actual provider-reported
usage—including failed or cancelled calls—and releases only unused commitment.
No model call may dispatch with a missing, expired, insufficient, or mismatched
reservation.

### 21.6 Idempotency

`idempotency_records` is keyed by explicit platform/tenant scope, effective
principal or pool worker, operation, and key. It stores request commitment,
accepted result commitment, response/resource reference, accepted event IDs,
and expiry. Every command performs this lookup before recomputing mutable
server-derived defaults. Reusing a key with a different request commitment is
`idempotency_conflict`.

All inbound signals, queue dispatches, actions, communications, and migration
messages use stable idempotency or source keys.

### 21.7 Trigger policy

Triggers may:

- enforce immutability;
- maintain audit timestamps;
- validate direct tenant keys and critical same-tenant relationships;
- prevent unsafe deletion;
- enqueue an outbox row within the same transaction.

Triggers must not:

- invoke models or tools;
- perform network requests;
- enqueue by writing undocumented vendor tables;
- infer an entire workflow;
- execute arbitrary dynamic SQL;
- hide business writes from the command result.

### 21.8 Coordinator claim fencing

Outbox messages, due timers/waits, stale-action reconciliation, retention work,
catalog refresh, and other coordinator batches use the same fenced claim
protocol.

Claimable rows contain:

- claimant service instance;
- hashed claim token;
- monotonically increasing fencing generation;
- claim and lease-expiry timestamps;
- attempt count, next retry time, and last error;
- current status and mutable version.

Bounded claim functions select with `FOR UPDATE SKIP LOCKED`, increment the
generation, store the token hash, and return the plaintext token once.
`acknowledge`, `fail`, `extend`, and reconciliation commands require the current
unexpired token and generation. A delayed coordinator cannot acknowledge,
delete, or overwrite work claimed by its replacement.

Outbox publication uses a stable message ID/idempotency key. Publication success
is acknowledged only after the destination confirms that identity. This protocol
also governs timer release, retention deletion, action reconciliation, and
projection rebuild batches.

## 22. Security model

### 22.1 Boundaries

AgentDb uses four reinforcing boundaries:

1. the API authenticates a tenant principal or a platform pool worker; tenant
   context is derived from principal identity or a successful fenced claim;
2. capability, role, object, artifact, and policy checks authorize operations;
3. database roles restrict reachable commands and schemas;
4. forced RLS and constraints enforce tenant and state invariants.

RLS protects against application query mistakes. It does not make a leaked
all-tenant API database credential tenant-safe. That credential is trusted,
isolated, rotated, monitored, and never given to ordinary agents.

### 22.2 Database roles

| Role | Login | Purpose |
| --- | --- | --- |
| `agentdb_owner` | No | Owns `core` |
| `agentdb_migrator` | Deployment only | Signed platform/module migrations |
| `agentdb_extension_owner` | No | Approved extensions |
| `agentdb_queue_owner` | No | Owns only `pgboss` |
| `agentdb_queue_migrator` | Deployment only | Pinned queue migrations |
| `agentdb_api` | Yes | Execute public command/query functions |
| `agentdb_pool_worker_api` | Yes | Authenticate pool workers, claim, and initialize attempt context only |
| `agentdb_coordinator` | Yes | Bounded maintenance/reconciliation |
| `agentdb_queue_api` | Yes | Minimal fetch/touch/complete/fail |
| `agentdb_queue_coordinator` | Yes | Send/schedule/queue maintenance |
| `agentdb_schema_judge` | Service only | Read isolated schema revisions and write findings |
| `agentdb_migration_executor` | Service only | Apply one approved immutable revision |
| `agentdb_analytics_builder` | Service only | Rebuild derived structures |
| `agentdb_health` | Yes | Health/version checks |
| `agentdb_backup` | Operations only | Backup and restore |

Bootstrap revokes schema/database creation and all application-object privileges
from `PUBLIC`, revokes `CREATE` on schema `public` from every runtime role, and
sets owner default privileges so future tables, sequences, and functions are not
implicitly executable/readable. Runtime roles receive only named command/query
execution and security-barrier view grants. Compatibility objects in `public`
are read-only, explicitly granted, and release-bounded.

No runtime role owns an application table or holds `SUPERUSER`, `BYPASSRLS`,
`pg_read_all_data`, or membership in an owner role.

API and coordinator each use separate core and queue pools. A queue-library
credential cannot read `core`; a core credential cannot access `pgboss`.

### 22.3 RLS

Every shared tenant table:

- stores `tenant_id` directly;
- enables and forces RLS;
- has both `USING` and `WITH CHECK`;
- uses indexed direct columns and leak-safe context helpers;
- is owned by a no-login owner;
- remains protected even from ordinary application table grants.

Cross-tenant maintenance occurs only through bounded security-definer functions
that claim limited batches, return minimal fields, and write audit events.

Platform-global catalog rows use `tenant_id IS NULL`, are writable only by
signed platform/module migration roles, and are exposed through explicit
read policies. Tenant-created catalog rows remain tenant-scoped. A nullable
catalog tenant key is never copied to operational tables.

`events` and mixed-scope event support tables force RLS. The tenant policy
admits only `scope_kind = 'tenant'` with the current `tenant_id`; a separate
platform policy admits `scope_kind = 'platform'` only to platform
administration/audit roles and narrow security-barrier projections. No runtime
role receives both policies. Pool-worker credentials can invoke claim/context
commands but receive no general platform-event read. Tenant-scoped event reads
also require event/object/run/artifact authorization. A platform event cannot
link to a tenant object.

### 22.4 Business authorization

Tenant equality is necessary but insufficient. Command authorization may include:

- active tenant, principal, and membership;
- organization/workspace role;
- case participant role and explicit access grant;
- a current permission in the exclusive `run_access_grants` ACL for run
  status/events/results/artifacts;
- object type and relationship policy;
- capability and exact tool grant;
- artifact classification and purpose;
- separation of duty;
- policy and state-machine guard;
- valid worker origin attempt.

Human, service, and external-signal commands use their own explicit authority.
They never fabricate worker tokens.

An agent principal mutating an existing case normally requires a validated
current origin attempt. The sole worker exception is the uncommon, explicit,
case-scoped `case.out_of_band_write` capability. It requires a purpose, short
validity, policy approval, and enhanced audit event; it never bypasses tenant,
case role, classification, transition, or separation-of-duty checks. No generic
service/agent grant implies this exception.

For a multi-object event, tenant RLS alone is not sufficient. Event queries
evaluate event classification and object-link visibility. They return only
authorized links and a payload projection safe for the caller; policy may
require access to every primary/affected object before revealing the event.
Security/audit events use dedicated permissions and are not exposed merely
because one linked business object is visible.

Run objects are explicitly rejected as targets by every generic
`object_access_grants` command and constraint. Run-specific commands and views
alone interpret `run_access_grants`. A grant does not bypass event payload
projection, hidden object links, artifact classification/purpose, or legal hold.
The hosted/public gateway stores no duplicate run ACL, quota, reservation,
artifact, or event ledger.

### 22.5 Access requests and temporary grants

When a principal lacks required access, it may create an `access_request`
identifying:

- requested capability, object/case/run/artifact scope, and purpose;
- requested duration and least privilege;
- originating task, attempt, and execution;
- data classification and policy context;
- required approver and separation-of-duty rule.

A dedicated grant broker may issue a `temporary_grant` only after approval for
non-run capability, object, case, or artifact scope. The grant records exact
scope, issuer, policy version, validity, use limits, and revocation. It expires
automatically, is checked at command time, and emits audit events on issue, use,
expiry, and revocation. An approved run-scoped request instead invokes
`grant_run_access` and creates a bounded `run_access_grants` row; neither
`capability_grants` nor `temporary_grants` may target a run.

The requester, approving principal, and grant broker are distinct capabilities.
An agent cannot approve or issue its own grant.

### 22.6 Optional direct SQL

Direct SQL is optional and read-oriented. Every login maps through protected
`session_user` records to one tenant, an accountable principal/service
capability, allowed purposes, and expiry—not merely to a tenant. It may access
only security-barrier views and functions that implement the same effective
workspace, case/run/object, purpose, and classification predicates as API
queries.
It receives:

- no base-table `SELECT` and no `core` write;
- no `pgboss` access;
- no cross-tenant role;
- no protected or module DDL;
- no arbitrary security-definer execution.

Tenant-wide analytical access requires an explicit, time-bounded, audited
administrative capability. Direct SQL is never an ordinary runtime-agent
credential.

### 22.7 Security-definer baseline

Every security-definer function:

- is owned by a no-login owner;
- pins `search_path` to trusted schemas;
- fully qualifies objects;
- revokes execute from `PUBLIC`;
- validates dynamic identifiers;
- accepts no arbitrary role or SQL expression;
- has explicit input limits;
- is covered by permission and tenant-negative tests.

### 22.8 Data protection

- Secrets are external handles.
- Sensitive fields and artifacts carry classifications.
- Logs and traces redact credentials, tokens, personal data, and artifact bodies.
- Encryption in transit is required.
- Storage encryption and envelope-key integration are deployment requirements.
- Legal holds override retention deletion.
- Backup access is separately authorized and audited.
- Exports preserve classification and provenance.

`classification_profiles` and immutable `classification_profile_versions`
define sensitivity, handling, residency, purpose, export, and redaction rules.
`retention_profiles` and immutable `retention_profile_versions` define minimum
and maximum retention, legal-hold behavior, payload erasure, envelope retention,
and archival. Every classification or retention reference targets an exact
version; mutable labels are never relied upon for historical enforcement.

## 23. Database command boundary

The API invokes versioned command/query functions. Runtime roles do not receive
general DML on protected tables.

Required command families include:

### 23.1 Identity and objects

- `provision_tenant`, `activate_tenant`, `suspend_tenant`,
  `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
  `complete_tenant_deletion`;
- `register_principal`, `transition_principal`;
- `sync_external_identity`, `accept_entitlement_snapshot`,
  `accept_quota_policy_snapshot`;
- `grant_capability`, `revoke_capability`;
- `create_organization`, `transition_organization`;
- `create_workspace`, `transition_workspace`;
- `register_object`, `relate_objects`, `end_object_relationship`;
- object and relationship queries filtered by effective access.

Tenant commands are platform-administrator commands, never ordinary tenant
commands. Provisioning creates the tenant, opaque schema, baseline modules,
catalog, grants, and default workspace idempotently before activation.
`replace_default_workspace` requires an active same-tenant workspace and
atomically changes the pointer. The prior default cannot be deleted while still
referenced, and a workspace containing live cases/objects must be migrated or
retained. Suspension and deletion stop new claims/dispatch before advancing
state; deletion remains subject to legal holds and retention policy.

### 23.2 Publication, installation, deployment, and pools

- `register_publisher`, `transition_publisher`, `rotate_publisher_key`;
- `register_agent_definition`, `publish_agent_version`,
  `deprecate_agent_version`, `retire_agent_version`;
- `install_agent_definition`, `select_installation_version`,
  `transition_agent_installation`;
- `create_agent_deployment`, `transition_agent_deployment`;
- `create_deployment_pool`, `transition_deployment_pool`;
- `register_pool_worker`, `rotate_pool_worker_credential`,
  `revoke_pool_worker`;
- publisher/definition/version/install/deploy/pool queries filtered by platform
  or tenant authority.

Publication commands require a governed publisher and signed immutable content.
Installation creates or binds exactly one same-tenant principal of kind
`agent`. Deployment commands prove installation/version/pool compatibility.
Pool-worker commands
never create tenant membership.

### 23.3 Runs, grants, and reservations

- `accept_query`, `create_run`, `create_child_run`, `transition_run`,
  `cancel_run`;
- `grant_run_access`, `revoke_run_access`;
- `reserve_usage`, `commit_usage`, `release_usage`,
  `reconcile_usage_reservation`;
- `reserve_active_run`, `release_active_run`,
  `reconcile_active_run_reservation`;
- `reserve_model_call_budget`, `settle_model_call_budget`,
  `release_model_call_budget`;
- grant-filtered run status, event, result, and artifact queries.

`accept_query` follows Section 21.4 exactly. `grant_run_access` is the only run
ACL writer. Reservation commands pin immutable entitlement/quota/pricing inputs,
use stable idempotency, and emit generic events.

### 23.4 Cases

- `create_case`;
- `transition_case`;
- `reopen_case`;
- `evaluate_case_completion`;
- `add_case_participant`, `remove_case_participant`;
- `accept_case_intake`, `propose_case_resolution`,
  `resolve_case_intake`, `quarantine_case_intake`;
- `get_case`, search, and timeline.

`create_case` registers the object, inserts case projection and initial state,
appends `case.created`, and writes required outbox records atomically.

### 23.5 Events and signals

- `ingest_signal`;
- internal typed `emit_event`;
- `correct_event_attribution`;
- event/timeline queries;
- projection rebuild through coordinator-only functions.

There is no public unattributed or untyped generic append command.

### 23.6 Tasks and work

- `create_task`, `add_task_dependency`, `transition_task`;
- `assign_task`, `accept_task_assignment`, `release_task_assignment`;
- `create_work_item`, `dispatch_work`;
- `claim_work`, `claim_pool_work`, `begin_attempt_context`,
  `heartbeat_attempt`, `park_attempt`;
- `complete_attempt`, `fail_attempt`, `cancel_work`;
- `inspect_dead_letters`, `authorize_redrive`;
- `create_schedule`, `revise_schedule`, `disable_schedule`;
- `create_timer`, `cancel_timer`.

### 23.7 Execution and context

- `start_execution`, `record_execution_step`, `finish_execution`;
- `create_model_call_intent`, `reserve_model_call_budget`,
  `record_model_call`, `settle_model_call_budget`, `record_tool_call`;
- `create_checkpoint`;
- `create_context_manifest`, `record_compiled_context`;
- `allocate_artifact_upload`, `extend_artifact_upload`,
  `finalize_artifact_upload`, `abort_artifact_upload`;
- authorized artifact/context queries.

### 23.8 Waits and collaboration

- `create_wait`, `satisfy_wait`, `cancel_wait`;
- `request_attention`, `resolve_attention`;
- `record_decision`;
- `create_handoff`, `accept_handoff`, `reject_handoff`;
- `create_proposal`, `revise_proposal`, `submit_proposal`,
  `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
  `withdraw_proposal`;
- `record_communication`.

### 23.9 Actions

- `prepare_action`;
- `approve_action`, `reject_action`;
- `begin_action_attempt`;
- `record_action_result`;
- `mark_action_unknown`;
- `begin_action_reconciliation`;
- `reconcile_action`;
- `cancel_action`;
- `prepare_compensation`.

`begin_action_reconciliation` is allowed only from `unknown` or an existing
`reconciliation_required` state and returns its own action-attempt token.
`reconcile_action` records the provider lookup outcome; it does not perform the
lookup implicitly.

### 23.10 Governance

These command contracts are installed only with the accepted governance or
learning capability profile:

- `submit_schema_change`, `submit_schema_revision`;
- `record_schema_validation`;
- `approve_schema_revision`;
- coordinator/executor-only migration and catalog-refresh commands;
- `record_evaluation`, `propose_learning`, `request_learning_review`,
  `accept_learning`, `reject_learning`, `supersede_learning`,
  `start_learning_experiment`, `complete_learning_experiment`,
  `start_learning_rollout`,
  `pause_learning_rollout`, `resume_learning_rollout`,
  `complete_learning_rollout`;
- `request_access`, `approve_access`, `issue_temporary_grant`,
  `revoke_temporary_grant`;
- `install_module`, `upgrade_module`, `disable_module`.

Every lifecycle command requires expected version where applicable, idempotency,
authorization/policy evaluation, immutable event emission, and atomic
outbox/timer writes. Corresponding queries apply the same effective-access
policy as commands.

## 24. HTTP and SDK contract

### 24.1 Contract generation

This document owns semantic meaning and invariants. SDK-exported JSON Schema and
generated, committed OpenAPI are the executable release contracts for exact
payload shapes, methods, headers, status codes, and errors; they are subordinate
to this specification and may not silently change its semantics. Every release
records their versions and checksums. Contract tests require all three to agree.

HTTP JSON is camelCase. Database and Python internals may use snake_case.
Datetimes use RFC 3339 UTC. Unknown additive response fields are tolerated.
Breaking semantics require a versioned contract.

### 24.2 Required `/v1` resources

- `/v1/tenants` for standalone administration;
- `/v1/organizations`;
- `/v1/workspaces`;
- `/v1/publishers`, `/v1/agent-definitions`, and immutable versions;
- `/v1/agent-installations`, `/v1/agent-deployments`,
  `/v1/deployment-pools`, pool workers, and
  `/v1/deployment-pools/{poolId}/claim`;
- `POST /v1/queries`;
- `/v1/runs/{runId}` status, events, result, cancellation, grants, and artifacts;
- `/v1/usage-reservations`, `/v1/active-run-reservations`, and
  `/v1/model-call-budget-reservations` administrative/reconciliation
  projections;
- `/v1/objects` and relationships;
- `/v1/cases`, participants, transitions, state, completion, and timeline;
- `/v1/tasks`, dependencies, work, attempts, waits, signals, and decisions;
- `/v1/events`;
- `/v1/executions`, steps, calls, checkpoints, and trace;
- `/v1/context/items`, manifests, and compiled snapshots;
- `/v1/artifacts`;
- `/v1/communications`;
- `/v1/actions`;
- `/v1/queue/items`, claim, heartbeat, park, settlement, and watermarks;
- `/v1/evals` and `/v1/learnings`;
- `/v1/catalog`, `/v1/catalog/bundle`, modules, and schema-change requests;
- `/v1/agents`, tools, capabilities, policies, and state machines;
- `/v1/access-requests` and temporary grants;
- `/v1/knowledge/query` and `/v1/experiments` when installed.

### 24.3 Query and run contract

`POST /v1/queries` is a convenience command over the canonical run/work model,
not a synchronous execution path. It requires an idempotency key, submitter
identity, query/input, and normally an authorized `installationId`. A stable
`(publisherKey, stableKey)` selection is accepted only through a server-owned,
versioned route-selection policy. After deriving tenant and principal, AgentDb
must resolve exactly one active authorized installation, deployment, immutable
version, and compatible pool. Zero candidates returns `route_not_found`; more
than one returns `ambiguous_route` and creates no run, reservation, work,
dispatch, event, or outbox. The caller cannot disambiguate with tenant,
deployment, pool, or entitlement values. Hosted demo paths submit their
governed demo installation explicitly. The resolved tuple and selection-policy
version are part of the immutable accepted result commitment and run admission
evidence, not the caller-controlled raw request commitment.

The request may carry authorized case context, but acceptance does not create a
task parent. It returns `202 Accepted` with the object-backed run ID, status
`queued`, links, accepted policy/entitlement versions, and no execution ID.
Acceptance performs only the transaction in Section 21.4.

Run operations are:

- `GET /v1/runs/{runId}` — grant-filtered current projection;
- `GET /v1/runs/{runId}/events` — keyset cursor over authoritative
  `run_event_stream` sequence with payload/link redaction;
- `GET /v1/runs/{runId}/result` — immutable result artifact projection when
  terminal and authorized;
- `POST /v1/runs/{runId}/cancel` — idempotent governed cancellation;
- `/v1/runs/{runId}/grants` — exclusive grant create/list/revoke contract;
- `GET /v1/runs/{runId}/artifacts` and artifact download — current run grant
  plus artifact classification/purpose enforcement;
- grant create/revoke operations restricted to authorized grantors.

Publisher/definition/version APIs use stable publisher keys and immutable
version checksums. Installation/deployment APIs are tenant-scoped and expose
their operational principal and exact selected version. Pool/worker APIs are
platform-admin operations; the worker claim route authenticates a pool worker
without tenant input and returns only claim-derived attempt context.
Reservation APIs expose accepted, committed, released, expired, and
reconciliation states and never permit callers to supply an unverified
entitlement amount or pricing version.

The browser-facing `/public/v1/*` gateway remains outside AgentDb. It
authenticates or creates a pseudonymous principal and invokes these canonical
commands. It owns no run, ACL, artifact, quota, reservation, usage, or event
ledger.

### 24.4 Errors

Errors include stable code, message, correlation ID, retryability, and structured
details. Required classes include:

- `authentication_required`;
- `permission_denied`;
- `tenant_scope_violation`;
- `not_found`;
- `version_conflict`;
- `idempotency_conflict`;
- `stale_attempt`;
- `invalid_transition`;
- `policy_denied`;
- `approval_required`;
- `completion_requirements_unmet`;
- `action_reconciliation_required`;
- `capability_not_installed`;
- `validation_failed`;
- `rate_limited`;
- `quota_exceeded`;
- `occupancy_exceeded`;
- `route_not_found`;
- `ambiguous_route`;
- `budget_reservation_required`.

Authorization failures must not leak cross-tenant existence.

### 24.5 Existing Cogit SDK compatibility

Existing routes and models remain supported:

- `Context` remains immutable request metadata;
- `Case` projects from `cases` plus active participants;
- `QueueItem` projects from work plus current attempt/dispatch state;
- execution and step records remain serializable;
- `assignedAgentIds` projects active coordinator/worker agent participants;
- legacy retry fields are read-only projections from work attempts;
- current case and queue status vocabularies remain wire-compatible.

The exact existing kernel routes retained are:

- `/v1/executions`;
- `/v1/execution-steps`;
- `/v1/agents`;
- `/v1/cases`;
- `/v1/knowledge/query`;
- `/v1/queue/items`;
- `/v1/queue/{queue_name}/claim`;
- `/v1/queue/watermarks`;
- `/v1/evals`;
- `/v1/learnings`;
- `/v1/experiments`.

On the legacy claim route, `queue_name` is a logical SDK name. The server maps it
to an authorized internal tenant/capability route; it is never accepted as a
physical vendor queue name.

Internal work status projects to existing `QueueItem.status` as follows:

| Internal | Existing wire status |
| --- | --- |
| `pending`, `available` | `pending` |
| `claimed` | `processing` |
| `parked` | `parked` |
| `succeeded` | `processed` |
| `failed` | `failed` |
| `dead`, `cancelled` | `dead` |

Until the SDK adds `cancelled`, cancellation projects as `dead` with a structured
cancellation error.

Hosted compatibility facades may retain `/ai-org/executions`,
`/ai-org/execution-steps`, `/ai-org/agents`, and `/ai-org/cases`. They translate
authentication and shape, invoke canonical `/v1` commands, emit deprecation
telemetry, and perform no second write.

Every compatibility route/field has a published support horizon and replacement.
Removal requires release-note notice, deprecation telemetry, migration fixtures,
and proof that supported clients no longer depend on it. Shadow comparison is
read-only and never constitutes a second canonical writer.

Legacy case helpers are constrained:

- `check_batch` is a read-only, tenant-authorized source-key
  existence/status lookup;
- `find_or_create` is idempotent by source key;
- `claim`/`release` uses a compatibility task and is allowed only in documented
  legacy mode;
- `complete` closes only a legacy single-task case whose completion policy
  passes;
- `set_status` invokes the transition matrix rather than arbitrary patching.

Shared concurrent workers require the token-capable SDK. An old queue client
without fencing must not be advertised as safe for multi-worker coordination.

`/v1/agents` is a read/write compatibility projection over
`agent_definitions`, selected immutable version, `agent_installations`, and the
installation principal. Its legacy `id` is the tenant
`agent_installation_id`; responses also expose `definitionId`, `versionId`, and
`publisherKey`/`stableKey`. Writes invoke installation/version commands. The
route never implies or recreates a parallel writable logical-agent table.

## 25. Queue and coordinator protocol

### 25.1 Transport boundary

AgentDb uses a current, exactly pinned `pg-boss` release only after verifying:

- caller-supplied deterministic job IDs;
- manual fetch;
- heartbeat/touch;
- complete/fail;
- dead-letter and redrive;
- job lookup and reconciliation;
- least-privilege grants;
- migration behavior.

Code accesses `pg-boss` through its supported public API. Direct queries or
writes to undocumented vendor tables are prohibited except isolated diagnostic
adapters covered by version-specific tests and never used as the public
contract.

### 25.2 Queue topology

Queues are partitioned by capability/risk/priority according to measured scale,
with authenticated tenant isolation as a hard constraint. A physical queue may
be shared across tenants only behind the trusted broker described in the claim
protocol; an ordinary tenant worker never fetches from it directly. Otherwise,
the internal route is tenant-and-capability scoped. Every job carries opaque
work and dispatch IDs, not bulk business payload.

Pool workers authenticate to the AgentDb API and receive only claim-derived
work/attempt context; they do not receive `pgboss` credentials or enumerate a
shared route. The trusted broker may fetch across tenants but cannot create an
attempt until canonical deployment/pool/version routing derives one tenant.

Queue policies define retry, backoff, dead letter, expiry, concurrency, and
retention. Semantic attempt policy remains in AgentDb.

### 25.3 Recovery matrix

| Failure | Required behavior |
| --- | --- |
| Crash before intent commit | No external action or queue send occurred |
| Crash after outbox commit | Coordinator publishes idempotently |
| Crash after queue fetch before attempt | Reconcile/expire dispatch; no false active attempt |
| Worker loses lease | Replacement may claim; old token is fenced |
| External timeout after dispatch | Action becomes `unknown`; reconcile before retry |
| Provider callback repeated | Inbox/source ID deduplicates |
| Queue job missing | Reconcile from semantic dispatch and redrive safely |
| Agent version retired | Case/tasks remain; compatible version resumes |
| No runnable work | Explicit wait/attention or invariant signal |
| Poison work exhausted | Dead letter plus attention; case policy decides outcome |
| Database restart | Recover from durable projections, streams, attempts, and outbox |

## 26. Replay, projection rebuild, and historical analysis

There are four different operations:

1. **Historical query:** read events/evidence as of a sequence or time.
2. **Projection rebuild:** deterministically recompute a current read model.
3. **Decision replay:** reevaluate logic against recorded inputs without
   committing external effects.
4. **Execution resume:** create new work from a checkpoint and current truth.

They must not be conflated.

Case projection rebuild:

- reads immutable case stream positions in sequence;
- applies a versioned deterministic reducer;
- verifies snapshot and stream hashes;
- writes to an isolated candidate projection;
- compares with the live projection;
- replaces only through a controlled coordinator command;
- never dispatches historical work or actions.

Historical model experimentation writes a new experiment/evaluation record. It
does not rewrite historical events, decisions, or outcomes.

## 27. Compatibility and migration

### 27.1 Coexistence

During hosted migration one PostgreSQL installation may contain:

- `public`: approved extensions and temporary read-only compatibility views
  only; legacy application tables remain a migration source outside the
  hardened AgentDb namespace;
- `core`: canonical AgentDb platform;
- `pgboss`: internal queue transport;
- `tenant_t_<opaque>`: governed tenant domain schema;
- isolated scratch/derived schemas.

There is exactly one authoritative writer for each resource at every phase.
Best-effort dual writes are prohibited.

### 27.2 Current Cogit case migration

For every legacy case:

- provision and persist the tenant's canonical default workspace before case
  import when no explicit legacy workspace exists;
- preserve tenant and source natural key;
- map status without inventing semantics;
- register an object and case;
- map a processed agent to an installation principal and participant/task
  assignment where justified;
- validate and copy bounded metadata;
- map reliable retry evidence to work/attempt records;
- preserve timestamps and external ID mapping;
- append one `case.imported` event with source revision/checksum.

Do not invent historical events that the source never recorded.

Legacy executions and steps are imported as historical projections/evidence with
source checksums and explicit completeness and each receives a synthetic
imported attempt. Known deployed agents map to publisher, definition, immutable
version, tenant installation/principal, and deployment where evidence supports
each identity. Unknown or incomplete provenance maps to a governed migration
publisher and non-executable `legacy_unknown` definition/version whose manifest
says attribution is incomplete; migration never guesses publisher, model, code,
tool, policy, pool, or version identity.

After cutover:

- AgentDb owns publishers accepted for operation, definitions/versions,
  installations/deployments, runs/grants/reservations, cases, tasks, work,
  attempts, actions, events, and execution evidence;
- retries belong below the case;
- execution completion does not close a case;
- legacy fields and routes are projections/facades only.

### 27.3 Hosted dispatch and fan-out migration

If AI Org remains an execution provider, it is an adapter:

- AgentDb work and attempt identity is canonical;
- dispatch intent is recorded before the AI Org request;
- AI Org request ID is the provider/transport reference;
- callback or polling result settles the same attempt idempotently;
- AI Org and `pg-boss` share the same attempt/action/idempotency identity.

AI Org and `pg-boss` must never independently retry the same non-idempotent
business action. Transport retry cannot create a second action intent.

Legacy scheduled fan-out maps as follows:

- schedule trigger to a durable AgentDb schedule/wakeup policy;
- each fan-out item to a task/work item;
- parent execution to an object-backed coordinating run and immutable batch
  artifact where present;
- child execution to run-linked work, synthetic imported attempt, and execution;
- legacy cursor metadata to imported evidence, not future canonical state;
- `activeExecutionId`/`leaseExpiresAt` to migration evidence only, then retired.

Cutover stops the legacy fan-out/retry claimant for a tenant before AgentDb
dispatch becomes authoritative.

`migration_cutovers` persists, per tenant and resource family, the source and
target systems, current authoritative writer, source/target watermarks,
validation checksum, cutover event, rollback eligibility, and timestamps.
Routing changes compare-and-set this record. No process infers authority from
deployment order or a feature flag alone.

### 27.4 Query and run migration

Every accepted legacy asynchronous query maps to one object-backed run, initial
submitter grant, admission reservations, run-only work item, deterministic
dispatch, generic acceptance event, run/tenant-audit positions, and outbox.
Backfill preserves external run/query IDs through `resource_refs`, principals,
timestamps, status, input/result artifacts, usage evidence, and checksums.
Legacy rows never gain invented executions: an execution is imported only with
evidence and a synthetic imported attempt.

Cutover routes `/v1/queries` and `/v1/runs/*` to canonical commands before the
legacy query writer is disabled. Read-only shadow comparison may verify status,
events, grants, artifacts, and usage, but no gateway or compatibility facade
writes a second run/ACL/reservation ledger.

### 27.5 Identity, entitlement, and deployment synchronization

Hosted Cogit or another external provider remains authoritative for product
credential lifecycle and commercial desired state. AgentDb is the sole writer
for accepted principals/external identity bindings, accepted
installation/deployment configuration, entitlement/quota-policy snapshots,
admission, reservations, and usage evidence. Lifecycle synchronization uses:

- stable event IDs and an atomic source outbox;
- monotonically increasing source revisions and AgentDb last-applied revision;
- immutable normalized snapshots with content commitments;
- tombstones for revocation/deletion and explicit higher-revision restore;
- `migration_cutovers` naming one current writer per tenant/resource family.

Older or duplicate messages cannot clear newer suspension, revocation,
entitlement, deployment, or deletion state. Dispatch never synchronously reads
the external control plane. Cutover changes writer authority with compare-and-
set and a recorded event; deployment order or a feature flag alone is not
authority.

### 27.6 Factory integration

Factory DB is a specialized module or peer, not a competing AgentDb core:

- AgentDb provides generic object, case, run, task, work, attempt, execution,
  event, action, context, policy, and evidence identities;
- Factory retains repository, objective/task group, sprint and self-sprint, run,
  session, branch, commit, merge, worktree, evaluator/verdict, and
  software-delivery tables;
- cohosted Factory tables live in the tenant domain schema as a versioned module;
- separate Factory deployments integrate through AgentDb APIs and resource refs;
- Factory transport rows never become business truth;
- a Factory run/objective may link to a case;
- Factory tasks and executions map to generic identities without duplicate
  independently authored facts;
- vector indexes and graph projections may support Factory repository retrieval
  and process mining, but remain derived/rebuildable rather than canonical
  ownership or event history.

A legacy `factory` schema may coexist only as a migration source or temporary
compatibility surface. New cohosted installations never create it as a second
canonical namespace: its typed tables install into the tenant's opaque domain
schema, and cutover records the sole writer and source-to-object mappings.

### 27.7 Cutover and rollback boundary

Migration uses:

1. contract fixtures and current-system hardening;
2. AgentDb foundation;
3. backfill and read-only shadow validation;
4. tenant-by-tenant command cutover;
5. tenant module rollout;
6. legacy worker/write retirement.

Before semantic cutover, routing may revert and shadow data may be rebuilt.
After AgentDb-only operations such as multi-object events, case reopen, action
reconciliation, or governed schema evolution, the legacy model is lossy.
Recovery is forward fix or complete AgentDb restore, not a false backward
projection.

## 28. Packaging and deployment

### 28.1 Release bundle

AgentDb ships as a versioned deployment bundle:

- PostgreSQL 17 image with approved pinned extensions;
- immutable SQL migrations for roles, `core`, RLS, commands, catalogs, and
  tenant baseline;
- pinned `pg-boss` and its explicit migration;
- Node 22 API/coordinator/tooling image;
- generated OpenAPI and SDK contract fixtures;
- Compose and production deployment examples;
- backup, restore, upgrade, and verification commands;
- security, compatibility, recovery, and migration tests.

It does not ship a prepopulated mutable PostgreSQL data directory.

The pinned extension manifest is:

- baseline approved/required where used by migrations: `pgcrypto`, `citext`,
  `pg_trgm`, `btree_gist`, and `pg_stat_statements`;
- optional profiles: `pgaudit` for compliance and `vector` for derived/context
  search;
- prohibited by default: untrusted procedural languages, arbitrary foreign data
  wrappers, `pg_cron` while `pg-boss` owns timers, and extensions requiring
  routine runtime superuser authority.

Any additional extension requires a signed release decision, version pin,
privilege review, backup/restore test, and updated manifest. Runtime roles cannot
install extensions.

### 28.2 Processes

One service image exposes separate entry points:

- `agentdb api`;
- `agentdb coordinator`;
- `agentdb migrate`;
- `agentdb verify`;
- schema judge and migration executor modes where enabled.

API, coordinator, judge, and executor run as separate processes with separate
credentials and resource limits.

### 28.3 Migration lifecycle

The one-shot migrator:

1. acquires an advisory migration lock;
2. checks versions and immutable checksums;
3. installs approved extensions with deployment authority;
4. applies expand migrations;
5. migrates the pinned queue schema with a separate credential;
6. performs bounded backfills and validation;
7. applies explicitly authorized contract migrations;
8. seeds catalogs idempotently;
9. records every applied immutable migration/checksum in `schema_migrations`;
10. records compatible release surfaces in `component_versions`;
11. exits before runtime startup.

API startup fails when required migrations are missing. It never silently runs
privileged DDL. Persistent installations do not depend on
`docker-entrypoint-initdb.d` for upgrades.

### 28.4 Deployment modes

- **Standalone:** one AgentDb installation, API, coordinator, PostgreSQL, and
  object store.
- **Hosted Cogit:** Cogit facade/auth plus shared or dedicated AgentDb. Cogit
  authenticates the request, derives tenant/principal context, forwards a
  signed short-lived assertion and idempotency/correlation metadata, and
  exposes compatibility routes; AgentDb still performs object/case/policy
  authorization.
- **Local single tenant:** same schema/API and seeded tenant; no bypass of tenant
  columns, event recording, or commands.
- **Regulated dedicated:** same contracts in a tenant-dedicated database.

Deployment topology does not change application semantics.

SQLite may be used only for disposable client caches, tests, or export artifacts.
It is not an AgentDb backend: it cannot satisfy the canonical concurrency, RLS,
queue, event-stream, migration, or extension contracts.

### 28.5 Per-tenant-schema operational envelope

Every release profile publishes verified limits for supported tenant-schema
count, PostgreSQL catalog size, migration fan-out and maintenance window,
backup/restore time, and failure isolation. Provisioning refuses to exceed the
installation's declared envelope. New tenants are assigned to another AgentDb
installation or `dedicated_database` with the same API and logical contracts.
Existing tenants move only through a recorded one-writer cutover with validated
backup/restore and source/target watermarks.

Exceeding a measured bound never authorizes replacing tenant schemas with a
shared EAV layout, per-agent schemas, or an unrecorded move. Readiness and
capacity telemetry expose proximity to each published limit without revealing
tenant data.

## 29. Operations

### 29.1 Health and readiness

API readiness requires database connectivity, complete `schema_migrations`,
compatible `component_versions`, required extensions, and command access.
Coordinator readiness additionally
requires queue and maintenance locks. Dependency status reports queue, object
store, and telemetry without secret details.

### 29.2 Backup and disaster recovery

Baseline:

- PostgreSQL physical backup and point-in-time recovery;
- object-store versioning/retention aligned with artifact metadata;
- encryption-key recovery procedure;
- periodic isolated restore test;
- post-restore queue/domain and artifact/hash reconciliation;
- documented RPO/RTO profiles.

A backup is not accepted until restore and reconciliation succeed.

A restored installation starts in recovery/read-only mode with worker dispatch,
queue redrive, outbox publication, and external actions frozen. Before enabling
work it reconciles:

- every action that may have been in flight at or after the recovery point,
  using stable provider operation/idempotency identities;
- queue jobs and semantic dispatches;
- inbox/outbox watermarks;
- object-store versions and hashes;
- event-stream heads and integrity anchors.

Unresolved provider effects become `unknown`. No non-idempotent action or job is
blindly redriven. Runtime dispatch resumes only after an authorized recovery
decision records reconciliation completion and remaining exceptions.

### 29.3 Retention

Retention policies cover events, artifacts, traces, raw ingestion, context,
communications, idempotency, queue transport, and derived data independently.
Legal hold and audit requirements are explicit. Vendor queue retention never
defines business evidence retention.

Partition high-volume event and audit tables only after measured volume, using
time/tenant-aware designs that preserve per-case, per-run, and per-execution
retrieval.

### 29.4 Observability

Metrics and traces include:

- correlation, tenant where policy permits, publisher/definition/installation/
  deployment/pool, case, run, object, task, work, attempt, execution, event, and
  action IDs;
- API latency/errors and authorization denials;
- queue lag, claim, heartbeat, expiry, dead-letter, and redrive;
- outbox/inbox and dispatch reconciliation;
- run admission, grant denials, usage/occupancy/model-call reservations, and
  settlement/reconciliation;
- case age, wait age, stalled cases, task status, and completion failures;
- action ambiguity and compensation;
- context size/redaction and artifact failures;
- schema/catalog drift and migration state;
- RLS/security anomalies;
- backup/restore and integrity-anchor verification;
- per-tenant-schema capacity-envelope utilization and cutover state.

OpenTelemetry/Phoenix is observability, not canonical business truth.

## 30. Advanced optional capabilities

These capabilities extend the canonical model without changing its authority
only after their signed capability profile is accepted:

- hybrid full-text/vector context retrieval over authorized context and
  artifacts;
- safe text-to-SQL through read-only, tenant-bound, cost-limited query plans;
- dynamic interface descriptors generated from semantic catalog and policy;
- graph projections for relationship exploration and process mining;
- automated derived-dataset design under analytics-only permissions;
- experiments comparing agent/model/tool/policy/schema versions;
- knowledge and learning modules behind stable capability errors when absent.

Text-to-SQL never receives write authority or unbounded query execution.
Generated interfaces do not define authorization. Vector and graph indexes are
rebuildable projections and never become canonical truth.
Before profile acceptance, exact physical contracts are intentionally absent
and related endpoints return `capability_not_installed`.

## 31. Functional requirements

### Identity, objects, and cases

- **FR-001:** Register, suspend, restore, and tombstone tenants idempotently.
- **FR-002:** Represent organization hierarchy and scoped memberships without
  equating organization with tenant.
- **FR-003:** Create workspaces and enforce workspace-scoped authorization.
- **FR-004:** Register governed publishers, stable agent definitions, immutable
  agent/tool versions, and tenant installations.
- **FR-005:** Register selected first-class objects while preserving typed
  relational state.
- **FR-006:** Represent every case as a business object.
- **FR-007:** Relate a case to multiple typed business objects.
- **FR-008:** Store current case projection, immutable state versions, and
  ordered events.
- **FR-009:** Support explicit case completion, cancellation, and reopen.

### Events, traces, and evidence

- **FR-010:** Append an immutable event with actor, time, schema, hash,
  correlation, and causation.
- **FR-011:** Attribute one event to multiple objects.
- **FR-012:** Allocate authoritative platform/tenant audit and per-case,
  per-run, and per-execution sequence.
- **FR-013:** Preserve immutable model/tool/action/context evidence without
  storing hidden chain-of-thought.
- **FR-014:** Correct historical facts only through superseding records/events.
- **FR-015:** Verify anchored stream integrity.

### Work and coordination

- **FR-016:** Create tasks and cycle-free dependencies.
- **FR-017:** Separate work, dispatch, attempt, and execution identity.
- **FR-018:** Claim work atomically with a unique attempt token for either a
  tenant principal or a pool worker whose tenant is derived at claim.
- **FR-019:** Reject every stale worker-originated mutation.
- **FR-020:** Park work without retaining a worker or active lease.
- **FR-021:** Retry and dead-letter transport without making queue state case
  truth.
- **FR-022:** Resume from checkpoints and current canonical state.

### Context and collaboration

- **FR-023:** Store provenance-aware context items and links.
- **FR-024:** Compile an authorized, budgeted immutable context manifest.
- **FR-025:** Record the exact rendered input and hash.
- **FR-026:** Store structured communications, waits, signals, decisions,
  attention, and handoffs.
- **FR-027:** Enforce classification and case/object access during retrieval.

### Rules and effects

- **FR-028:** Distinguish preferences from enforceable policies and invariants.
- **FR-029:** Enforce versioned state-machine transitions.
- **FR-030:** Normalize database, policy, tool, and provider feedback into
  signals.
- **FR-031:** Persist external-action intent before provider dispatch.
- **FR-032:** Represent `unknown`, reconciliation, and compensation explicitly.
- **FR-033:** Keep secrets outside ordinary database strings and trace payloads.

### Schema, ingestion, and learning

- **FR-034:** Maintain an agent-readable semantic schema/column catalog.
- **FR-035:** Install signed versioned tenant modules.
- **FR-036:** Allow agent-proposed schema changes through scratch, judge,
  approval, and restricted execution.
- **FR-037:** Prevent runtime DDL on persistent production schemas.
- **FR-038:** Import raw data idempotently with quarantine and reconciliation.
- **FR-039:** Build derived analytics without write authority over canonical
  state.
- **FR-040:** Evaluate complete cases and preserve versioned evidence.
- **FR-041:** Store learnings as governed proposals, never silent mutation.

### Security and compatibility

- **FR-042:** Enforce forced RLS on every shared tenant table.
- **FR-043:** Derive request tenant/principal from trusted authentication.
- **FR-044:** Enforce case/object/capability policy in addition to RLS.
- **FR-045:** Keep queue, core, migration, and backup credentials separate.
- **FR-046:** Preserve compatible Cogit SDK serialization and legacy facade
  behavior.
- **FR-047:** Support hosted, standalone, local, and dedicated deployment with
  one semantic contract.
- **FR-048:** Request, approve, issue, expire, and revoke temporary access
  without self-grant.

### Publication, runs, admission, and control plane

- **FR-049:** Preserve `(publisher_key, stable_key)` as the stable external
  definition identity while using governed publisher/definition foreign keys.
- **FR-050:** Bind every tenant installation to one operational agent principal
  and every deployment to a compatible installation/version/pool route.
- **FR-051:** Authenticate shared-pool workers without prior tenant context and
  derive all tenant/publication authority from a fenced claim.
- **FR-052:** Represent every run as a case-less or case-linked control object
  distinct from tasks, work, attempts, executions, and sessions.
- **FR-053:** Use `run_access_grants` as the exclusive run ACL and compose it
  with event/object/artifact disclosure policy.
- **FR-054:** Reserve usage-window quota and active-run occupancy atomically in
  independent ledgers.
- **FR-055:** Reserve and settle worst-case model-call tokens/cost with immutable
  intent idempotency and pricing/exchange-rate provenance.
- **FR-056:** Accept a query by atomically creating run/grant/reservations/work/
  dispatch/events/outbox and no production execution.
- **FR-057:** Enforce run-only, task-only, and run-plus-task parent, case, and
  publication-routing invariants.
- **FR-058:** Require every production execution to inherit constrained
  case/task/run/publication identity from a non-null fenced attempt.
- **FR-059:** Support platform and tenant events in one envelope, typed platform
  attribution, and separate platform/tenant audit access.
- **FR-060:** Publish stable type identities and immutable versions under one
  platform/tenant/module ownership pattern.
- **FR-061:** Keep inbox receipt, case intake, resolver candidates, signals, and
  bulk ingestion as distinct identities that emit generic events.
- **FR-062:** Synchronize external identity/commercial desired state through
  monotonic snapshots, tombstones, and one-writer cutover without synchronous
  dispatch reads.
- **FR-063:** Expose `/v1/queries`, `/v1/runs/*`, publication/install/deploy/pool
  resources, grants/reservations, and `/v1/agents` as an installation
  compatibility projection.
- **FR-064:** Keep the public gateway, product authentication, marketplace UI,
  and billing transactions outside AgentDb with no duplicate operational
  ledgers.
- **FR-065:** Advertise one baseline capability profile and return
  `capability_not_installed` until optional profiles and their physical
  contracts are accepted.

## 32. Nonfunctional requirements

- **NFR-001 Security:** least privilege, fail-closed authorization, audited
  privilege use, secret redaction, and tenant-negative tests.
- **NFR-002 Durability:** committed canonical state survives process, worker,
  queue, runtime, and deployment restart.
- **NFR-003 Integrity:** constraints, hashes, idempotency, fencing, and
  reconciliation prevent silent contradiction.
- **NFR-004 Availability:** no long-running case requires one long-lived process
  or lease.
- **NFR-005 Scalability:** indexes and bounded commands support tenant, case,
  queue, and time access paths; large bodies are externalized.
- **NFR-006 Reproducibility:** agent, model, tool, policy, schema, context,
  evidence, and code versions are attributable.
- **NFR-007 Explainability:** accepted outcomes can be traced through events,
  evidence, decisions, and policies.
- **NFR-008 Privacy:** purpose, classification, retention, redaction, export, and
  deletion are explicit and testable.
- **NFR-009 Portability:** the HTTP/SDK contract is language-neutral; PostgreSQL
  is the canonical shared backend.
- **NFR-010 Maintainability:** forward-only checksummed migrations and generated
  contracts prevent schema/API drift.
- **NFR-011 Observability:** failures, waits, stale work, ambiguity, security,
  and migration drift are measurable.
- **NFR-012 Recovery:** documented RPO/RTO and tested restore/reconciliation.
- **NFR-013 Admission concurrency:** quota, occupancy, and budget races never
  over-admit across API replicas.
- **NFR-014 Event atomicity:** canonical encoding, deterministic attribution and
  stream lock order, idempotency, hash heads, and rollback are testable.
- **NFR-015 Production assurance:** platform/tenant/case/run/execution stream
  roots are externally anchored; reduced assurance is explicit only in
  local/test profiles.
- **NFR-016 Operational envelope:** supported tenant-schema count, catalog size,
  migration fan-out/window, backup/restore time, and failure isolation are
  measured and published; overflow uses another installation or
  `dedicated_database`.
- **NFR-017 Contract consistency:** semantic specification, migrations, schema
  snapshots, OpenAPI, SDK fixtures, and tests disagree only by blocking release.

## 33. Verification and acceptance criteria

### 33.1 Contract tests

- SDK camelCase payloads round-trip against generated OpenAPI.
- Datetimes, additive fields, status values, errors, and idempotency are fixed
  by fixtures.
- Legacy Cogit clients retain documented basic case/execution behavior.
- Legacy `cases.check_batch` remains read-only and tenant-scoped.
- Token-capable clients demonstrate park, heartbeat, and stale-attempt errors.

### 33.2 Tenant and authorization tests

- A second tenant cannot discover, read, mutate, infer existence, or link any
  first tenant row.
- Application roles are non-superuser, non-owner, and non-`BYPASSRLS`.
- Missing request context fails closed.
- A provisioning/suspended tenant cannot claim or execute work.
- Tenant lifecycle rejects stale source revisions and invalid transitions;
  restore requires a higher revision and successful reprovision checks.
- The active default workspace cannot be suspended/retired/deleted without an
  atomic same-tenant active replacement.
- Caller-supplied tenant IDs cannot change authenticated scope.
- Organization/workspace membership cannot bypass case/object permission.
- Revoked participant, capability, tool grant, or attempt immediately loses
  mutation authority.
- Principal, installation, definition/version, deployment, pool, and worker
  mismatches are rejected by tenant- and route-preserving constraints.
- Artifact classification and separation of duty are negatively tested.
- An access requester cannot approve or issue its own temporary grant, and an
  expired grant fails immediately.
- `case.out_of_band_write` is denied unless explicitly case-scoped, approved,
  current, and audited.
- Direct SQL sees only the same purpose/classification/object scope authorized
  for its accountable principal; tenant membership alone reveals nothing.
- A multi-object event does not leak hidden objects or payload fields through a
  visible object link.
- Generic capability/temporary/object grants reject run scope. An approved
  run-scoped access request can create only a bounded `run_access_grants` row.

### 33.3 Object and case tests

- A case and typed domain object share stable object identity without storing
  domain state in the registry.
- A subtype row with the wrong object type/class/storage target is rejected.
- One case links to multiple customers/orders/invoices and one object may relate
  to multiple cases according to policy.
- Scope/owner/assignment reads have one normalized authoritative source.
- Concurrent case commands produce one winner and a structured conflict.
- Event order and state version remain atomic with projection updates.
- Task or execution success does not close a case.
- Owner/accountable overlap is rejected when the active case/task contract is
  singular. When plural responsibility is explicitly enabled, overlap is
  bounded by policy and the singular projection is unavailable rather than
  choosing arbitrarily.
- Completion fails until every deterministic requirement passes.
- Reopen preserves and supersedes prior outcome.
- A six-month virtual-time case waits without active process or lease and resumes
  with a reproducible timeline.
- Email, webhook, upload, API, and schedule ingress for one source/object
  lifecycle converge on one case; ambiguous matching creates attention.
- Source-less case creation succeeds; partial source keys and duplicate complete
  source keys fail, and `find_or_create` rejects a missing source key.
- `case_state_facts` cannot mutate state independently; supersession/retraction
  preserves immutable provenance tied to the exact state version and event.
- Inbox receipt, one accepted intake, immutable resolution candidates, signals,
  and bulk records cannot collapse into or author competing event streams.

### 33.4 Event and trace tests

- Attempts to update/delete immutable records fail under every runtime role.
- Attempts to mutate event attribution or relationship assertions fail.
- Removing a correction assertion or attribution head mismatch is detected by
  correction-event/audit-stream integrity verification.
- Multi-object event attribution is queryable.
- Per-case and per-execution ordering survives concurrent writers and verifies
  against the specified canonical encoding.
- Per-run, tenant-audit, and platform-audit ordering survives concurrent writers.
- Concurrent first platform append creates and locks exactly one null-safe
  platform stream head; duplicate platform heads and sequences are impossible.
- The append suite proves payload externalization, preallocated IDs, RFC 8785
  encoding/domain separation, sorted attribution, complete stream-set
  derivation, sorted stream-head locking, hash/head update, identical retry,
  conflicting retry, serialization retry, and all-or-nothing rollback.
- Node, Python, and PostgreSQL golden-fixture tests produce byte-identical
  `agentdb-event-v1` commitments, record hashes, and stream hashes for every
  normative normalization boundary.
- Slow or failed object-store upload occurs before database locks, and an
  aborted command leaves no visible artifact/event while bounded cleanup removes
  an unreferenced immutable object.
- Cleanup racing an event transaction can claim only the fenced lease or let
  the transaction commit; it cannot delete content referenced by a committed
  artifact/event, and a losing consumer cannot use a cleaned generation.
- A platform event has no tenant, uses typed platform links, enters the platform
  audit stream, and cannot link a tenant object; a caused tenant mutation emits
  a separate tenant event.
- One event cannot occupy two positions in the same stream; attribution
  correction changes only the effective assertion view.
- Corrections append rather than mutate.
- Stream/hash verification detects mutation when checked against a trusted
  external anchor.
- Trace retrieval identifies exact agent/model/tool/policy/context/evidence
  versions and excludes secrets.

### 33.5 Queue and recovery tests

- Concurrent claim returns one current attempt.
- Tenant A cannot fetch, infer, delay, dead-letter, or starve tenant B transport
  work.
- Every deterministic post-fetch rejection reaches its specified complete,
  quarantine, reschedule, or dead disposition without creating an attempt.
- Crash at every replacement-dispatch/old-job-completion boundary leaves either
  the old job or one committed deterministic replacement.
- An expired worker is fenced from every command, not only settlement.
- Heartbeat never revives a replaced attempt.
- Queue/core heartbeat and settlement interruption converges through the
  documented reconciliation protocol.
- Crash between semantic park and transport completion redelivers as
  `already_parked` without executing work.
- An expired coordinator claim cannot acknowledge a newer outbox, timer,
  retention, or reconciliation claim.
- Crash at every dispatch/outbox/action boundary preserves durable recovery
  evidence and never blindly redispatches a non-idempotent effect. Where the
  provider offers neither idempotency nor status lookup, the action remains
  `unknown`/requires attention rather than claiming automatic convergence.
- Missing/duplicate vendor jobs reconcile to semantic dispatch state.
- Dead-letter creates attention and does not silently fail a case.
- Restart of every service reconstructs the complete timeline.
- Two tenants route through one shared pool without a worker selecting or
  leaking tenant identity; every mutation rejects a mismatched
  worker/pool/version/installation/deployment/attempt token.

### 33.6 Action tests

- No provider call occurs before committed intent.
- Two principals cannot prepare the same provider/account/operation/idempotency
  effect twice.
- Approval and separation of duty block dispatch.
- Timeout after possible dispatch becomes `unknown`.
- Non-idempotent retry is blocked until reconciliation.
- A `not_applied` reconciliation may authorize one new fenced attempt that
  reuses the same action/provider-operation/idempotency identity.
- A stale action-attempt token cannot record provider result or reconciliation.
- Provider operation/intent/action and attempt/action mismatches are rejected by
  composite constraints.
- Provider callbacks resolve exactly one uniquely constrained provider
  operation/action.
- A delayed provider callback racing a current reconciliation attempt converges
  under the action/provider-operation lock without losing evidence or accepting
  two outcomes.
- Case cancellation never labels a possibly dispatched effect `cancelled`.
- Expired human approval never transitions an action/case as approved.
- Compensation is a new authorized action with its own evidence.
- At most one nonterminal compensation targets an original action, and linked
  dispatch/success/failure/ambiguity drives the documented original projection.

### 33.7 Context tests

- Context selection respects access, classification, precedence, and budget.
- Equal-ranked conflicting primary context bindings fail closed; mandatory
  overlays compose to the most restrictive result and the complete resolved set
  is present in the manifest.
- Manifest item versions and compiled input hash are reproducible.
- Historical and current context are visibly distinct.
- Historical compilation pins exact resource versions and fails when a module
  cannot prove them.
- Summary/hypothesis cannot overwrite canonical state.
- Large data is passed by authorized reference, not bulk prompt embedding.

### 33.8 Schema-governance tests

- Runtime DDL fails.
- Execution-mode grants cannot propose schema changes; schema-planning grants
  cannot perform business actions or production DDL, and checkpoints cannot
  switch modes.
- Scratch changes cannot reach production directly.
- Unsafe protected/RLS/destructive operations are rejected by the judge.
- Approved immutable revisions alone can be executed.
- Submitted proposal versions and operations are immutable; revision creates a
  superseding version, and acceptance revalidates its exact base versions.
- Every learning command follows the specified state/event matrix, including
  failed experiment, rollout pause/resume, and failed rollout paths.
- Base schema/catalog drift invalidates validation and approval before execute.
- Concurrent revisions serialize safely.
- Physical schema and semantic catalog agree before activation.
- A failed migration cannot report installed status.

### 33.9 Migration and operations tests

- Backfill preserves external IDs, counts, natural keys, timestamps, and hashes.
- Legacy fan-out maps schedule/items/parent/children/cursor to the documented
  schedule/work/execution/evidence identities before its old lease is retired.
- AI Org and `pg-boss` cannot create independent retries for one non-idempotent
  action.
- Shadow comparison finds deliberate divergence.
- Cutover has one writer.
- Backup restore reconstructs DB/object-store references and queue/domain state.
- Restored dispatch remains frozen until potentially in-flight external actions
  are reconciled.
- Readiness fails on incompatible migration or extension versions.
- Extension verification rejects unmanifested/prohibited extensions and runtime
  install authority.

### 33.10 Publication, run, and admission tests

- Duplicate `(publisher_key, stable_key)` definitions are rejected before and
  after export/import; unauthorized publisher strings confer no authority.
- Platform/tenant/module type owners satisfy exact owner-FK exclusivity and
  scoped uniqueness; unauthorized or mutable type-version publication fails.
- Published agent versions are immutable, installation principals are
  same-tenant and kind `agent`, deployments match installation/version/pool,
  and a pool pins one definition/version.
- Two principals in one tenant cannot read, infer, cancel, list events for, or
  download artifacts from each other's runs without a current grant.
- Generic object grants cannot target runs. Run grants still cannot bypass event
  link/payload redaction or artifact classification/purpose.
- Concurrent usage-window and occupancy requests admit exactly the allowed
  count/amount; release of one ledger does not release the other.
- Query retry with the same commitment returns the same run, grant,
  reservations, work, dispatch, and event positions without duplicate usage.
  It returns that result even after route/policy changes because lookup precedes
  resolution. A changed raw request commitment returns `idempotency_conflict`.
- If the submitter's run grant is revoked, replay of the accepted query key
  returns nonleaking `permission_denied` and no cached run fields; restoring
  access reveals the same original result without duplicate acceptance.
- Bare `(publisherKey, stableKey)` selection resolves exactly one authorized
  installation/deployment/version/pool under the pinned selection policy or
  fails with `route_not_found`/`ambiguous_route` before durable acceptance.
- Query acceptance creates no execution. Claim creates one fenced attempt, then
  execution creation succeeds only with that current attempt.
- Run-only, task-only, and run-plus-task tests reject every missing parent,
  mismatched case, or mismatched publication-routing tuple.
- A run event cursor remains stable across multiple executions and process
  restarts.
- A model call cannot dispatch without sufficient current token/cost
  reservation; retry of one intent cannot reserve twice; failed/cancelled calls
  settle actual usage and release only unused commitment.
- Out-of-order external identity, entitlement, and deployment revisions cannot
  overwrite newer snapshots or tombstones; cutover always identifies one
  writer, and dispatch works with the accepted snapshot while the external
  control plane is unavailable.
- Production verification fails without external platform/tenant/case/run/
  execution anchors; local/test reports reduced assurance explicitly.
- Baseline installations omit unaccepted optional physical contracts and return
  `capability_not_installed` for their APIs.

## 34. Delivery roadmap

This is the scope-complete target specification. Delivery is phased to reduce
risk, not to create alternate architectures. A spike that changes a normative
identity, invariant, lifecycle, or boundary must update this document in place
before implementation.

### Stage 0 — authority and bootstrap

Deliver the authority cutover in this file, freeze physical names and command
vocabulary, retain existing `core` migrations, complete the role/migration/API/
coordinator bootstrap gate, and generate one schema/contract manifest.

Gate: fresh install, repeat migration, checksum tamper, public-schema
hardening, role isolation, startup, readiness, release-manifest, and
cross-language event-encoding golden-fixture tests pass.

### Stage 1 — identity, objects, and generic events

Deliver tenants, principals, organizations, workspaces, selective object types
and objects, stable event types and immutable versions, events, typed platform
and tenant attribution, platform/tenant audit positions, inbox/outbox/
idempotency, forced RLS, and command boundaries.

Gate: two-tenant isolation, object subtype enforcement, immutable generic
events, platform/tenant scope, canonical append/lock/hash/idempotency/rollback,
null-safe concurrent platform-head allocation, type-owner/version publication,
concurrent audit ordering, and no-direct-runtime-DML tests pass.

### Stage 2 — executable publication/query vertical

Deliver publishers, stable definitions, immutable versions, installations,
deployments, pools, worker identities, object-backed runs, exclusive run grants,
usage/occupancy/model-call reservations, run-only work and deterministic
dispatch, `pg-boss` publish/claim/heartbeat/settlement, fenced attempts and
executions, run/execution streams, minimal model-call evidence and budget
settlement, result artifacts, basic context manifests, `/v1/queries`,
`/v1/runs/*`, and the `/v1/agents` compatibility projection.

Gate: duplicate stable-key rejection; two-tenant shared-pool isolation;
two-principal run isolation; quota/occupancy races; no duplicate reservation on
retry; no execution before claim; stable multi-execution run cursor; model-call
budget enforcement; stale-worker rejection; crash convergence; no queue truth;
and a process-modeler query surviving full restart with immutable artifacts all
pass.

### Stage 3 — coordination hardening

Deliver park, continuation, redrive, dead-letter, checkpoints, safe resume,
normalized execution steps/model/tool calls, coordinator fencing,
reconciliation, and retention batches.

Gate: park leaves no active worker or transport authority; redelivery returns
`already_parked`/`already_settled` without duplicate execution; stale
coordinator claims cannot acknowledge replacement work.

### Stage 4 — cases and long-running coordination

Deliver case types and object-backed cases, source-less case rules, state
versions and provenance facts, tasks and assignments, task-aware work,
participants, intake/resolution, waits, signals, attention, decisions,
handoffs, communications, and explicit completion/reopen.

Gate: run-only/task-only/run-plus-task constraints, case lifetime, six-month
wait, intake convergence, projection rebuild, and deterministic completion
tests pass.

### Stage 5 — actions, advanced context, and evidence

Deliver immutable action intents/provider operations, unknown/reconciliation/
compensation, full context-policy resolution, evaluations/golden cases, and
verified production integrity anchors.

Gate: ambiguous-provider, compensation, context reproduction, complete-case
evaluation, and external-anchor verification pass.

### Stage 6 — optional domain modules and governed evolution

After accepting the corresponding capability profile, deliver the expanded
semantic catalog, signed optional modules, ingestion/derived datasets,
scratch/judge/approval/executor separation, and schema-planning mode. Exact
optional physical contracts become normative only with that profile.

Gate: optional capabilities remain absent and return
`capability_not_installed` beforehand; once installed, catalog consistency,
isolation, immutable approval, and migration safety tests pass. This stage must
not delay the publication/run vertical.

### Stage 7 — hosted migration and public product

Deliver hosted identity/entitlement/configuration synchronization and one-writer
cutover, canary tenant migration, public gateway/UI outside AgentDb,
signup/installation adapters, production recovery/SLO/security gates, and
legacy retirement.

Gate: revision/tombstone races, one-writer cutover, canary reconciliation,
security review, restore drill, published per-tenant-schema operational
envelope, dedicated/sharded fallback, and production SLOs pass.

## 35. Resolved decisions

The following are no longer open architectural forks:

1. PostgreSQL 17 is the canonical shared backend.
2. This file is the sole semantic authority; former Proposal 012 split documents
   are historical implementation input.
3. The platform schema is `core`; tenant schemas are `tenant_t_<opaque>`.
4. `schema_migrations` and `component_versions` remain separate.
5. Tenant and organization are distinct, and agent-specific schemas are
   prohibited.
6. Important entities use a selective object registry; not every row is an
   object.
7. Every case is a business object and every run is a control object.
8. Typed tables/projections are authoritative current state; generic events are
   immutable accepted history. Reducer-backed replay is explicit per type.
9. Events use one envelope with required platform/tenant scope, stable types,
   immutable type versions, typed platform links, and platform/tenant/case/run/
   execution stream positions.
10. Case-state facts are immutable subordinate provenance, never independent
    case truth.
11. Inbox receipt, case intake/resolution, signals, and bulk ingestion are
    distinct identities and emit generic events.
12. Publishable agents use publisher, definition, immutable version,
    installation/principal, deployment, pool, and worker identities.
13. `(publisher_key, stable_key)` is the stable external definition key.
14. Pool workers are platform identities, not tenant principals; tenant context
    exists only after fenced claim.
15. Runs, tasks, work, dispatch, attempts, executions, sessions, and actions are
    separate identities with exact parent/routing invariants.
16. Every production execution requires a work attempt and inherits constrained
    case/task/run/publication identity; imports use synthetic attempts.
17. Query acceptance creates run/grant/reservations/work/dispatch/events/outbox
    but no execution.
18. `run_access_grants` is the sole writable run ACL; generic object grants
    cannot target runs.
19. Usage-window, active-run occupancy, and model-call token/cost commitments
    are atomic reservation lifecycles with distinct meters.
20. External identity/billing systems own credentials and commercial desired
    state. AgentDb owns accepted operational identity/configuration,
    entitlement snapshots, admission, reservations, and usage evidence.
21. Public gateway/UI, product authentication, marketplace rendering, and
    billing transactions remain outside AgentDb.
22. `pg-boss` is transport only and is exactly pinned after protocol
    verification; queue state is never business truth.
23. Worker mutations require current attempt fencing and all commands use one
    global lock order.
24. External actions use immutable intent, stable provider operation,
    `unknown`, reconciliation, and compensation.
25. Preferences are soft context; policies/invariants and state-machine guards
    are deterministic. Prompts/model output cannot grant authority.
26. Runtime DDL is prohibited. Optional governed evolution uses
    scratch/judge/approval/executor separation only after capability-profile
    acceptance.
27. The baseline semantic catalog is required; optional governance, analytics,
    graph, vector, text-to-SQL, and advanced modules do not block baseline and
    gain exact physical contracts only with an accepted profile.
28. Semantic, migration, OpenAPI, SDK, and test disagreement blocks release.
29. Event hashes are baseline and external platform/tenant/case/run/execution
    anchors are mandatory in production.
30. Tenant isolation profiles are `shared_cluster` and `dedicated_database`;
    both preserve the same logical tenant columns, commands, events, modules,
    and API semantics, and operational limits trigger another installation or
    dedicated database rather than an EAV/per-agent-schema fallback.
31. OpenTelemetry/Phoenix is not canonical truth, and Factory is a specialized
    module/API peer rather than a second generic core.

## 36. Implementation spikes that do not change the model

These require measurement or vendor verification but do not authorize a second
architecture:

1. Select and pin the exact `pg-boss` release after public-API and least-grant
   verification.
2. Measure and publish supported tenant-schema count, catalog size, migration
   fan-out/window, backup/restore time, and failure-isolation envelope.
3. Choose the bounded deterministic policy/guard expression engine.
4. Select object storage and envelope-encryption implementation.
5. Select the tenant module migration runner and scratch isolation mechanism.
6. Define RPO/RTO and retention profiles.
7. Benchmark event partitioning and select/verify the production external
   anchor mechanism and cadence; production anchoring itself is not optional.
8. Select the first production domain module and golden case set.

Results update this document's implementation defaults; they do not create
parallel specifications.

## 37. Design prohibitions

AgentDb must not:

- collapse a case into one execution or queue job;
- store tenant business state only in prompts, files, or generic JSON;
- turn every database row into an object;
- use the object registry as EAV;
- treat events as mutable state rows;
- author separate canonical case, run, execution, or audit event envelopes;
- fabricate a system tenant for platform events;
- use mutable event-type definitions for accepted events;
- create a duplicate tenant-local logical-agent identity beside
  definition/version/installation/principal;
- accept a free-text publisher as publication authority;
- let generic object grants target run objects or maintain a gateway run ACL;
- create a production execution before a fenced work attempt;
- accept caller-supplied tenant context from a pool worker;
- collapse usage-window, occupancy, and model-call budget commitments into one
  ambiguous counter;
- dispatch using a synchronous external identity/billing/control-plane read;
- claim exactly-once external effects;
- replay historical side effects;
- accept arbitrary unattributed event facts;
- trust source timestamps for stream order;
- trust caller-supplied tenant identity;
- grant ordinary agents direct protected-table DML or runtime DDL;
- use prompts as security or policy enforcement;
- let a stale worker mutate through another endpoint;
- expose provider secrets in database strings or traces;
- treat telemetry or vendor queue tables as canonical history;
- dual-write canonical resources independently;
- treat an unaccepted optional capability's aspirational tables as a baseline
  compatibility promise;
- fabricate migration history;
- silently apply learnings or schema changes;
- equate a user-facing case with a permanent agent identity.

## 38. Change control

Any normative change to this specification must include:

- the changed decision and rationale;
- affected schema, API, security, migration, and acceptance criteria;
- compatibility impact;
- migration and recovery plan;
- updated change-log entry.

An implementation detail that does not change these contracts may be documented
outside this file.

## 39. Change log

| Date | Version | Change |
| --- | --- | --- |
| 2026-08-25 | 1.1 | Cut semantic authority over to the current Proposal 012 provenance; reconciled `core`/`tenant_t_<opaque>` physical names, split migration/component ledgers, platform/tenant generic events and exact append locking/hashing, object-backed runs, publication/install/deploy/pool identities, exclusive run grants, atomic admission/model-call reservations, pool-worker claim context, attempt-bound executions, query/run/API compatibility, control-plane one-writer boundaries, baseline capability profile, tests, migration, and staged delivery. |
| 2026-08-23 | 1.0-draft | Consolidated AgentDb, long-running-case, Factory, and proposal material into one canonical specification; resolved the object, organization, event, policy, state-machine, catalog, and schema-evolution models. |