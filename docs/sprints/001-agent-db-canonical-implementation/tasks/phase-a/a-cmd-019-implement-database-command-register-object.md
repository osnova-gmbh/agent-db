---
id: A-CMD-019
phase: A
stage: 1
executionPhase: A
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-060
unlocks:
  - A-106
parent: A-061
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-CMD-019: Implement database command `register_object`

**Phase:** A — Executable foundation  
**Track:** Database command boundary: §23.1  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-061`](a-061-implement-protected-register-object-with-atomic-typed-row-creation.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§8.3, 23.1; §8; §23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-061`](a-061-implement-protected-register-object-with-atomic-typed-row-creation.md)

## Objective

Implement database command `register_object`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L496: ## 8. First-class object model
> L497:
> L498: ### 8.1 Decision
> L499:
> L500: AgentDb uses a selective common object registry.
> L501:
> L502: Important entities share event-addressable identity, but ordinary child, join,
> L503: line-item, and telemetry rows do not become objects merely because they exist.
> L504: The registry is not EAV and does not store arbitrary object state.
> L505:
> L506: An entity must be object-backed when at least one of these is true:
> L507:
> L508: - it has an independent durable lifecycle;
> L509: - users or agents address it directly;
> L510: - it is a permission or retention boundary;
> L511: - events, decisions, artifacts, or relationships target it;
> L512: - it must retain identity across schema or service boundaries.
> L513:
> L514: Registration is explicit:
> L515:
> L516: | Registration | Entities |
> L517: | --- | --- |
> L518: | Always object-backed | organizations, workspaces, cases, tasks, work items, work attempts, executions, actions, artifacts, attention items, decisions, handoffs, waits, communications, evaluations, learnings |
> L519: | Object-backed when independently addressable | tenant-domain customers, contacts, orders, invoices, products, projects, shipments, Factory runs/sprints/evaluator targets |
> L520: | Never object-backed by default | membership rows, task dependencies, event stream positions, queue dispatch internals, line items, join rows, staging records, telemetry spans, derived aggregates |
> L521:
> L522: A module may add an object-backed type only through its cataloged registration
> L523: policy. Exempting an entity from an “always” class requires a canonical-spec
> L524: change, not a local module decision.
> L525:
> L526: ### 8.2 `object_types`
> L527:
> L528: `object_types` defines versioned semantic types:
> L529:
> L530: - `id uuid`;
> L531: - `tenant_id uuid null` for platform-global types;
> L532: - `namespace`, `name`, `version`;
> L533: - `object_class`: `business`, `control`, `runtime`, or `evidence`;
> L534: - owning module and typed storage reference;
> L535: - natural-key definition;
> L536: - event, relationship, retention, and classification policies;
> L537: - optional JSON Schema for bounded extension envelopes;
> L538: - semantic description and examples;
> L539: - `status`, timestamps, checksum.
> L540:
> L541: Unique: `(tenant_id, namespace, name, version)` with a corresponding uniqueness
> L542: rule for global types.
> L543:
> L544: ### 8.3 `objects`
> L545:
> L546: `objects` is identity and governance metadata only:
> L547:
> L548: - `id uuid`;
> L549: - `tenant_id uuid`;
> L550: - `object_type_id uuid`;
> L551: - optional `workspace_id` and `organization_id`;
> L552: - `object_class`;
> L553: - stable display key and optional display name;
> L554: - registration status: `active`, `retired`, `tombstoned`;
> L555: - exact classification-profile and retention-profile versions;
> L556: - typed storage locator from the catalog;
> L557: - `version`, creation, update, and tombstone timestamps.
> L558:
> L559: The typed table owns business state. `objects` must not contain an arbitrary
> L560: `data jsonb` column. The object ID is reused as the primary key of its typed
> L561: table whenever the table is cohosted. The registry has a primary key on `id`
> L562: and unique keys on `(tenant_id, id)` and
> L563: `(tenant_id, id, object_type_id, object_class)` so typed tables can use
> L564: tenant- and type-preserving composite foreign keys.
> L565:
> L566: Example:
> L567:
> L568: `sql
L569: CREATE TABLE tenant_t_ab12cd34.customers (
L570:     id uuid PRIMARY KEY,
L571:     tenant_id uuid NOT NULL,
L572:     object_type_id uuid NOT NULL,
L573:     object_class text NOT NULL DEFAULT 'business'
L574:         CHECK (object_class = 'business'),
L575:     customer_number text NOT NULL,
L576:     legal_name text NOT NULL,
L577:     status text NOT NULL,
L578:     version bigint NOT NULL DEFAULT 1,
L579:     created_at timestamptz NOT NULL,
L580:     updated_at timestamptz NOT NULL,
L581:     FOREIGN KEY (tenant_id, id, object_type_id, object_class)
L582:         REFERENCES core.objects
L583:             (tenant_id, id, object_type_id, object_class),
L584:     UNIQUE (tenant_id, customer_number)
L585: );
L586: `
> L587:
> L588: The module migration fixes or constrains the allowed `object_type_id`.
> L589: Registration and typed-row creation occur through one protected command.
> L590: Protected constraint triggers verify that the object type is global or belongs
> L591: to the same tenant, that its declared storage target matches the typed table,
> L592: and that no second incompatible subtype claims the same object.
> L593:
> L594: `objects` is the authoritative source of an object's workspace and owning
> L595: organization. If both are present, the organization must match the workspace's
> L596: organization or an explicit workspace policy must allow the cross-organization
> L597: scope. Subtype tables and API responses may expose these as read-only joins, not
> L598: independent authorization-bearing columns.
> L599:
> L600: ### 8.4 Object relationships
> L601:
> L602: `object_relationship_types` defines namespaced, directed semantics, inverse
> L603: labels, allowed source/target types, cardinality, temporal behavior, and whether
> L604: the relation is structural, observed, inferred, or proposed.
> L605:
> L606: `object_relationships` contains:
> L607:
> L608: - `id`, `tenant_id`;
> L609: - `source_object_id`, `relationship_type_id`, `target_object_id`;
> L610: - `role`, confidence, and provenance event;
> L611: - `valid_from`, `valid_to`;
> L612: - creation and supersession metadata.
> L613:
> L614: Relationships never replace important domain foreign keys. If a relationship is
> L615: structurally required for correctness, the typed domain table must also enforce
> L616: it with a foreign key or command invariant.
> L617:
> L618: Relationship commands and protected constraint triggers enforce same-tenant
> L619: endpoints, allowed source/target object types, temporal overlap, direction, and
> L620: declared cardinality. Proposed or inferred relationships are evidence only and
> L621: can never confer authority.
> L622:
> L623: `object_access_grants` adds explicit, time-bounded read or operation permissions
> L624: for non-case objects. Effective object access combines tenant membership,
> L625: organization/workspace role, object-type policy, relationship-derived authority,
> L626: classification, and explicit grants. Relationship-derived authority must be
> L627: declared by the relationship type; arbitrary graph reachability never grants
> L628: access.
> L629:
> L630: ### 8.5 Cases as business objects
> L631:
> L632: A case is always an `objects` row with `object_class = 'business'`, plus one
> L633: `cases` row using the same UUID as its primary key. `cases` carries the matching
> L634: `object_type_id`; a composite foreign key and protected constraint trigger
> L635: require it to equal both the object row type and the `case_types.object_type_id`.
> L636:
> L637: A case may itself be the main business object—for example, a request, claim,
> L638: review, engagement, or project. It may also coordinate work around other objects,
> L639: such as a customer, order, invoice, product, shipment, or installation. Those
> L640: links use typed foreign keys and/or `object_relationships`.
> L641:
> L642: The case is not automatically identical to its final product. It is the durable
> L643: operational lifecycle connecting the work, evidence, decisions, and effects
> L644: that produce or change business outcomes.
> L645:
> L2719: ### 23.1 Identity and objects
> L2720:
> L2721: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L2722: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L2723: `complete_tenant_deletion`;
> L2724: - `register_principal`, `transition_principal`;
> L2725: - `register_agent`, `publish_agent_version`, `retire_agent_version`;
> L2726: - `grant_capability`, `revoke_capability`;
> L2727: - `create_organization`, `transition_organization`;
> L2728: - `create_workspace`, `transition_workspace`;
> L2729: - `register_object`, `relate_objects`, `end_object_relationship`;
> L2730: - object and relationship queries filtered by effective access.
> L2731:
> L2732: Tenant commands are platform-administrator commands, never ordinary tenant
> L2733: commands. Provisioning creates the tenant, opaque schema, baseline modules,
> L2734: catalog, grants, and default workspace idempotently before activation.
> L2735: `replace_default_workspace` requires an active same-tenant workspace and
> L2736: atomically changes the pointer. The prior default cannot be deleted while still
> L2737: referenced, and a workspace containing live cases/objects must be migrated or
> L2738: retained. Suspension and deletion stop new claims/dispatch before advancing
> L2739: state; deletion remains subject to legal holds and retention policy.
> L2740:

## Scope

### In scope

- Implement database command `register_object`.
- The focused validation needed to prove: `register_object` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§§8.3, 23.1; §8; §23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `register_object`.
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

- [ ] `register_object` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
