---
id: A-API-006
phase: A
stage: 2
executionPhase: A
kind: api-resource
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-082
  - A-084
  - B-084
  - B-085
  - B-API-005
  - B-API-006
  - B-CMD-034
  - B-CMD-035
unlocks:
  - B-083
parent: A-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-API-006: Implement /v1/agents as the installation compatibility projection

**Phase:** A - Stage 2 publication and installation compatibility
**Track:** Required HTTP `/v1` resources
**Kind:** `api-resource`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`A-084`](a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md), [`B-084`](../phase-b/b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](../phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-API-005`](../phase-b/b-api-005-implement-publication-resources.md), [`B-API-006`](../phase-b/b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-CMD-034`](../phase-b/b-cmd-034-implement-publication-lifecycle-commands.md), [`B-CMD-035`](../phase-b/b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.4-7.6, 21.1-21.3, 23.2, and 24.2-24.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md)

## Description

Implement `/v1/agents` only as the specification 1.1 compatibility projection
over global publication identity and tenant installation identity. The legacy
`id` is `agent_installations.id`; it is not a definition ID, version ID,
principal ID, alias, or row from an `agents` table.

Reads project canonical publication/installation rows. Every accepted write is
translated to canonical publication or installation commands. The adapter owns
no domain state, performs no direct domain SQL, and cannot become a second
writer.

## Canonical basis

- Sections 7.4 through 7.6: global definitions/versions, tenant installations,
  deployments/pools, and separate principal identity.
- Sections 21.1 through 21.3: trusted request context, concurrency, and atomic
  command/event/outbox behavior.
- Section 23.2: publication, installation, and selected-version commands.
- Sections 24.2 through 24.5: required resources, stable errors, and the exact
  `/v1/agents` compatibility identity, response, write, and no-parallel-table
  contract.
- FR-004, FR-046, FR-049, FR-050, FR-063.
- Resolved decisions 5, 12, and 13.
- Design prohibitions 1 and 6.

## Compatibility identity and read projection

The resource MUST return:

- `id`: `agent_installations.id`, preserving the legacy compatibility field;
- `definitionId`: `agent_definitions.id`;
- `versionId`: the installation's selected immutable `agent_versions.id`;
- `publisherKey`: the governing publisher's stable key;
- `stableKey`: the stable definition key;
- any additional generated compatibility fields explicitly derived from
  canonical rows.

Reads join only:

- `agent_definitions`;
- `agent_versions`;
- `agent_installations`;
- the installation's same-tenant `principals` binding where principal data is
  part of the compatibility shape.

The projection MUST NOT synthesize an independent logical-agent lifecycle,
mutable version record, or alternate stable identity.

## Canonical write translation

Compatibility writes MUST resolve to the canonical command families:

- definition registration: `register_agent_definition`;
- immutable version publication: `publish_agent_version`;
- tenant installation: `install_agent_definition`;
- selected-version change: `select_installation_version`;
- installation lifecycle change: `transition_agent_installation`.

The adapter MUST:

1. use the standard authenticated command/query wrapper;
2. preserve tenant, actor/effective principal, trace/correlation, idempotency,
   and concurrency inputs;
3. invoke the relevant canonical command without writing domain rows directly;
4. return the canonical command result projected into the compatibility shape;
5. propagate typed canonical errors without partial compatibility state;
6. emit no duplicate domain event, outbox row, or audit row.

`register_agent` is not a command and MUST NOT be introduced as an alias,
stored procedure, queue operation, SDK method, or private second writer.

## Failure semantics

- Missing definition, version, installation, or principal: `not_found`.
- Cross-tenant access: `tenant_scope_violation`; unauthorized access:
  `permission_denied`.
- Invalid compatibility payload or unsupported legacy-only behavior:
  `validation_failed`.
- Stable-key, immutable-version, or stale mutable-version conflict:
  `version_conflict`; idempotency payload mismatch: `idempotency_conflict`.

Failures use the standard HTTP error envelope and leave no domain, audit,
outbox, or idempotency residue.

## Acceptance criteria

- [ ] The compatibility `id` equals `agent_installations.id`.
- [ ] Responses expose `definitionId`, `versionId`, `publisherKey`, and
      `stableKey` from canonical rows.
- [ ] Reads use only definitions, versions, installations, and the bound
      principal where required.
- [ ] Every write invokes exactly one appropriate canonical publication or
      installation command path.
- [ ] Idempotency, concurrency, authorization, audit, and outbox behavior are
      inherited from the canonical command.
- [ ] The adapter creates no domain table, repository, lifecycle, event, audit,
      outbox, or idempotency store of its own.
- [ ] No schema, SQL, fixture, generated contract, or test introduces a
      writable tenant `agents` table.
- [ ] No handler invokes or exposes `register_agent`.
- [ ] Generated OpenAPI and SDK artifacts label the route as compatibility
      behavior and identify the canonical replacement routes.
- [ ] Focused tests prove projection identity, canonical command delegation,
      idempotent replay, typed failures, cross-tenant denial, and transaction
      rollback.

## Negative acceptance

- Creating, updating, or deleting an `agents` row from this route MUST be
  impossible.
- Returning definition ID, principal ID, or an adapter-generated ID as legacy
  `id` MUST fail tests.
- Performing direct SQL or invoking both a compatibility writer and a canonical
  command MUST fail tests.
- Successful translation MUST produce only the canonical command's domain,
  audit, outbox, and event effects.

## Deliverables

- Compatibility query projection and HTTP adapter.
- Typed generated request/response/OpenAPI/SDK artifacts.
- Delegation, identity, authorization, idempotency, rollback, and
  no-second-writer tests.
- Deprecation guidance pointing clients to the canonical definition,
  installation, deployment, and pool resources.
