---
id: A-055
phase: A
stage: 2
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-053
  - A-DB-016
  - A-DB-017
unlocks:
  - A-056
  - B-083
  - D-024
  - D-043
  - D-DB-014
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-055: Create tools and immutable tool versions with operation schemas, risk, effects, and credential requirements

**Phase:** A - Stage 1 identity and structural truth
**Track:** Canonical Stage 1 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`A-DB-016`](a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md), [`A-DB-017`](a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`A-056`](a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md), [`D-024`](../phase-d/d-024-create-immutable-one-per-action-action-intents.md), [`D-043`](../phase-d/d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md), [`D-DB-014`](../phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 17.4, 20.3, 21.3, and 22.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Description

Implement stable tool identities and immutable tool versions. A tool version
captures executable and interface truth, including operation schemas, risk,
effect semantics, credential requirements, runtime metadata, provenance, and
content digests.

Tool publication is independent of tenant agent identity. Tenant use is granted
to an agent installation by A-056 and `installation_tool_grants`; there is no
`agent_tool_grants` bridge and no writable `agents` table.

## Canonical basis

- Section 17.4: immutable tool versions, exact operation manifests/schemas,
  risk, effects, credential handles, policy, approval, and grant requirements.
- Section 22.4: authorization checks the exact tool grant.
- Section 20.3: `tools` and `tool_versions` are canonical platform tables.
- FR-004, FR-007, FR-008, FR-050.

## Required behavior

1. Give each tool a stable immutable ID and governed stable key.
2. Store every release as a new immutable `tool_versions` row.
3. Record semantic version, manifest/runtime digest, operation schema digest,
   provenance, publication state, and timestamps.
4. Define each operation's input schema, output schema, risk class, side-effect
   class, credential requirement, and policy-relevant metadata.
5. Reject in-place mutation after publication; corrections publish a new
   version.
6. Enforce uniqueness and digest consistency for repeat publication.
7. Keep secrets out of manifests and schemas; credential requirements refer to
   opaque credential account/type metadata only.
8. Expose exact version identity for action intents, tool calls, policy
   evaluation, and installation tool grants.
9. Do not bind tool authority to a tenant-local `agent_id`.

## Failure semantics

- Unknown referenced schema/type/publisher authority: `not_found`.
- Unauthorized publication: `permission_denied`.
- Invalid semantic version, schema, digest, risk, effect, or credential shape:
  `validation_failed`.
- Stable-key collision, digest mismatch, or attempted immutable mutation:
  `version_conflict`.

Failed publication leaves no partial tool, version, audit, or outbox state.

## Acceptance criteria

- [ ] Tool identity is stable and tool versions are immutable.
- [ ] Operation input/output schemas are canonical and digest-pinned.
- [ ] Risk, side effects, credential requirements, and policy metadata are
      explicit.
- [ ] Repeat publication is deterministic and digest conflicts are rejected.
- [ ] Published rows cannot be updated in place.
- [ ] Downstream action intents and tool calls can pin an exact tool version.
- [ ] Tenant authority is delegated only through
      `installation_tool_grants`.
- [ ] No schema, command, or fixture creates `agent_tool_grants`, stores
      `agent_id` authority, or depends on an `agents` table.
- [ ] Focused tests cover valid publication, immutability, schema failure,
      digest mismatch, uniqueness, and rollback.

## Negative acceptance

- A mutable "current tool version" payload MUST NOT replace an immutable
  version row.
- Tool publication MUST NOT grant any principal or installation the right to
  invoke the tool.

## Deliverables

- Migration/model work for `tools` and `tool_versions`.
- Operation schema and digest validation.
- Focused tests and fixtures.
- Generated schema/type artifacts required by repository conventions.
