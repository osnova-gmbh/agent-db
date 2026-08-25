# 001E: Add complete machine-readable frontmatter to every executable ticket

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until all declared dependencies complete
**Dependencies:** [`001X`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md)
**Unlocks:** [`001F`](001f-expand-unicode-range-dependencies-into-explicit-arrays.md), [`001G`](001g-add-resource-lock-declarations-to-task-frontmatter.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md), [`001J`](001j-implement-task-manifest-compiler.md)

## Objective

Prepend a complete, deterministic YAML frontmatter contract to every current
executable Sprint 001 ticket, including Phase 0, so the manifest compiler and
scheduler never need to infer scheduling behavior from prose.

## Canonical authority

Every ticket must pin AgentDb Specification 1.1 at
[`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md):

- version: `1.1`
- SHA-256:
  `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

Any ticket generated from another authority version or checksum is an error,
not a warning.

## Dynamic ticket discovery

Write an idempotent script that recursively examines
`docs/sprints/001-agent-db-canonical-implementation/tasks/**/*.md`.

A Markdown file is executable when all of these are true:

1. its basename is not `README.md`;
2. its first H1 has the form `# <ticket-id>: <title>`;
3. it contains the standard `Phase`, `Kind`, `Optional`, `Status`, and
   `Dependencies` metadata needed to construct the schema below.

Include Phase 0 tickets and every post-`001X` A–G ticket that satisfies those
rules. Fail on an ambiguous or partially formed candidate rather than silently
skipping it. Calculate and report the ticket total from discovery; do not embed
a historical expected count.

Consume the final stage map and reconciled ticket inventory emitted by `001X`.
That map incorporates `001T`'s policy/seed, the downstream `001U`–`001W`
assignments, `001C`'s semantic split, and `001D`'s physical move and body
metadata. Do not read `001T`'s seed as though it were the final map.

## Frontmatter schema

The script must emit every field below for every executable ticket:

```yaml
---
id: A-018
phase: A
stage: 0
executionPhase: A
kind: implementation
optional: false
profile: baseline
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dependencies:
  - A-015
unlocks:
  - A-028
  - A-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---
```

### Field rules

- `id`: nonempty ticket ID; it must agree with the H1, filename convention, and
  registry.
- `phase`: quoted `"0"` for Phase 0 or the current documentary phase label
  `A`–`G`.
- `stage`: integer `0` through `7`, copied from the final post-`001X` stage map;
  it is not inferred from the phase letter or directly from `001T`'s seed.
- `executionPhase`: scheduler phase label (`"0"` or `A`–`G`) after all physical
  ticket moves. It normally equals `phase` and cannot be used to conceal a
  forward dependency.
- `kind`: normalized lowercase kind from the Markdown metadata.
- `optional`: YAML boolean, never the strings `yes` or `no`.
- `profile`: `baseline` for mandatory baseline work. Optional work uses the
  exact signed capability-profile identifier assigned by the semantic
  reconciliation; `optional` is not a profile name.
- `authority.version` and `authority.checksum`: the exact values above.
- `executionMode`: exactly `agent`, `aggregate`, or `gate`. Implementation and
  leaf tickets are `agent`; composition/integration closeouts are `aggregate`;
  release predicates are `gate`.
- `dependencies`: sorted, duplicate-free array of authoritative prerequisite
  IDs. Preserve any Unicode range scalars for `001F` to expand.
- `unlocks`: sorted reverse adjacency derived from authoritative scheduling
  edges. It is present for diagnostics only and is never accepted as readiness
  authority. Recompute it from `dependencies`, scheduled parent/leaf edges,
  `requiredLeaves`, and `gateMemberships`; do not trust copied Markdown
  `Unlocks` text.
- `parent`: one composition parent ID or `null`.
- `parentScheduling`: exactly `none`, `informational`, or `aggregate`.
  `none` requires `parent: null`; `informational` creates no scheduling edge;
  `aggregate` requires the parent to list this ticket in `requiredLeaves`.
- `requiredLeaves`: copy the sorted, duplicate-free array from the standardized
  ticket-body metadata written by `001D`. It contains hard completion
  prerequisites for an `aggregate` or `gate` and is `[]` for an `agent`.
- `gateMemberships`: copy the sorted, duplicate-free gate-ID array from the
  standardized ticket-body metadata written by `001D`. Membership creates a
  hard effective member-to-gate edge.
- `resources`: sorted, duplicate-free exclusive lock keys. Preserve values
  already assigned by semantic reconciliation; use `[]` only until `001G`
  completes the shared-write audit.
- `migrationSlot`: unique migration slot/path for a migration-writing leaf, or
  `null` for a ticket that does not write a migration. `001G` validates and
  completes these values.

## Body preservation

Before writing, capture the exact byte sequence from the first H1 through end of
file. Prepend frontmatter without reflowing, normalizing line endings, changing
whitespace, or rewriting any Markdown metadata/body text. On rerun, replace the
existing frontmatter deterministically and leave the body bytes unchanged.
Record pre/post body hashes in the script's verification output.

## Validation

The script must fail nonzero for:

- a discovered ticket missing any required field;
- duplicate IDs or disagreement among ID, H1, filename, and registry;
- an invalid enum, type, Stage 0–7 value, profile, parent relationship, or
  authority pin;
- a referenced dependency, parent, required leaf, gate, or derived unlock that
  does not exist;
- a `stage` value that differs from the final `001X` stage map, or a
  `requiredLeaves`/`gateMemberships` value that differs from its ticket-body
  source;
- body hash drift;
- frontmatter that changes on a second run.

### Out of scope

- Expanding dependency ranges; `001F` owns that operation.
- Completing resource locks and migration slots; `001G` owns that audit.
- Changing ticket prose, canonical excerpts, or acceptance criteria.
- Treating `unlocks` as scheduling authority.

## Acceptance criteria

- [ ] Every dynamically discovered executable ticket, including every Phase 0
      ticket, has valid YAML frontmatter with all fields defined above.
- [ ] The emitted ticket count equals the current discovery result; no
      hard-coded historical count is used.
- [ ] Every ticket pins specification version `1.1` and the exact canonical
      SHA-256 checksum.
- [ ] Every ID/reference resolves, and all enums and field types satisfy this
      schema.
- [ ] Every `stage` equals the final post-`001X` stage map, and every
      `requiredLeaves` and `gateMemberships` array exactly matches the
      machine-readable ticket-body metadata written by `001D`.
- [ ] `unlocks` equals the derived reverse adjacency and has no scheduling
      authority.
- [ ] The Markdown body of every ticket is byte-identical to its pre-write body.
- [ ] A second script run produces no diff.
- [ ] The manifest parser can load every discovered frontmatter without error.
