# B-DB-005: Implement canonical schema object `case_access_grants`: Bounded case/field/evidence access

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.4  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-012`](b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md), [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md)  
**Unlocks:** [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§9.4; §20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md)  

## Objective

Implement canonical schema object `case_access_grants`: Bounded case/field/evidence access. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L735: ### 9.4 Participants and authority
> L736: 
> L737: `case_participants` replaces JSON agent assignment:
> L738: 
> L739: - `id`, `tenant_id`, `case_id`, `principal_id`;
> L740: - role: `owner`, `coordinator`, `worker`, `reviewer`, `requester`, `approver`,
> L741:   `observer`, or versioned extension;
> L742: - status and validity interval;
> L743: - role-policy version and bounded constraints;
> L744: - join, leave, and attribution metadata.
> L745: 
> L746: Exactly one non-overlapping active `owner` participant exists for an active
> L747: case. Owner transfer takes the case lock and atomically ends the prior interval,
> L748: creates the new interval, updates events, and preserves history. A case-type
> L749: policy may explicitly permit plural ownership; when it does, the singular owner
> L750: projection is unavailable rather than arbitrarily selecting one.
> L751: 
> L752: A `coordinator` may decompose and assign work; a `worker` may claim compatible
> L753: work and submit evidence. One principal may hold multiple compatible roles.
> L754: Legacy `assignedAgentIds` projects active coordinator and worker agent
> L755: principals.
> L756: 
> L757: `case_role_permissions` maps versioned roles to operations.
> L758: `case_access_grants` adds bounded per-case, field, and artifact permissions.
> L759: 
> L760: The stable core permission keys are:
> L761: 
> L762: - `case.read`, `case.transition`, `case.complete`, `case.reopen`;
> L763: - `participant.manage`;
> L764: - `task.create`, `task.assign`, `task.transition`;
> L765: - `work.create`, `work.claim`, `work.settle`;
> L766: - `evidence.read`, `evidence.link`;
> L767: - `action.prepare`, `action.approve`, `action.reconcile`;
> L768: - `attention.request`, `decision.record`, `handoff.create`;
> L769: - `communication.read`, `communication.send`;
> L770: - `context.compile`.
> L771: 
> L772: Modules may add namespaced keys but cannot redefine core semantics.
> L773: 
> L774: Tenant membership alone is insufficient. Every case command checks active
> L775: membership, case role, explicit grants, capabilities, artifact classification,
> L776: separation-of-duty policy, and—when a worker acts—the current attempt token.
> L777: 
> L2294: ### 20.4 Object and case tables
> L2295: 
> L2296: | Table | Purpose |
> L2297: | --- | --- |
> L2298: | `object_types` | Versioned first-class object semantics |
> L2299: | `objects` | Common identity and governance envelope |
> L2300: | `object_relationship_types` | Allowed relationship semantics |
> L2301: | `object_relationships` | Temporal object graph |
> L2302: | `case_types` | Case state/lifecycle/completion contract |
> L2303: | `cases` | Current case projection and stream pointer |
> L2304: | `case_participants` | Normalized actors and roles |
> L2305: | `case_role_permissions` | Versioned role-operation map |
> L2306: | `case_access_grants` | Bounded case/field/evidence access |
> L2307: | `object_access_grants` | Bounded non-case object access |
> L2308: | `case_state_versions` | Immutable case snapshots |
> L2309: 

## Scope

### In scope

- Implement canonical schema object `case_access_grants`: Bounded case/field/evidence access.
- The focused validation needed to prove: `case_access_grants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.


## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§9.4; §20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `case_access_grants`: Bounded case/field/evidence access.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `case_access_grants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
