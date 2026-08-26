---
id: 001F
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001E
unlocks:
  - 001I
  - 001J
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001F: Expand Unicode dependency ranges in Markdown and YAML

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001E` completes
**Dependencies:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md)  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md), [`001J`](001j-implement-task-manifest-compiler.md)

## Objective

Expand every Unicode range expression in authoritative dependency metadata into
explicit ticket IDs in both the preserved Markdown metadata and YAML
frontmatter. Derive all file, range, and edge totals from the current ticket
tree.

## Scope

### In scope

- Discover every executable ticket using the same rules as `001E`.
- Parse both the Markdown `**Dependencies:**` value and the frontmatter
  `dependencies` array.
- Recognize en dash (`U+2013`) and em dash (`U+2014`) between IDs with the same
  nonnumeric prefix and numeric width, including prefixes such as `B-`,
  `C-CMD-`, and `G-QA-`.
- Expand every occurrence, not only the first range in a line or YAML scalar.
  A declaration may mix multiple ranges and individual IDs.
- Expand each range inclusively in numeric order, then sort the final dependency
  list by full ticket ID using ascending code-point order so it retains `001E`'s
  sorted-array invariant.
- Require both endpoints and every expanded ID to exist in the dynamically
  discovered registry. Fail on reversed bounds, mismatched prefixes or widths,
  missing IDs, malformed Unicode separators, repeated singleton IDs, or
  overlapping ranges. Never silently deduplicate invalid input.
- Rewrite Markdown dependency links/IDs and YAML dependency arrays to the same
  explicit ordered ID list.
- Recompute derived `unlocks` after expansion from the resulting authoritative
  scheduling edges.
- Calculate the pre-expansion range count, expanded-edge delta, and final
  explicit prerequisite-edge count from source on every run.

For example, a Markdown value containing two ranges must expand both:

```markdown
**Dependencies:** `B-006–B-008`, `C-CMD-009—C-CMD-011`, `A-015`
```

The matching YAML must contain each resulting ID as its own scalar; it must not
retain a comma-joined string or range token.

### Out of scope

- Expanding ranges that occur only in objectives, canonical excerpts, examples,
  or other non-metadata prose.
- Inventing a dependency not represented by the original metadata.
- Accepting a historical audited edge count as the expected result.
- Using `unlocks` as an input to range expansion or scheduling.

## Implementation requirements

1. Parse IDs structurally by prefix and numeric suffix; do not split on every
   dash because ticket prefixes themselves contain ASCII hyphens.
2. Process all range matches globally within each Markdown declaration and YAML
   scalar.
3. Compare the Markdown-derived dependency list with the YAML-derived list and
   fail before writing if they disagree semantically.
4. Write both representations deterministically, then parse them again and
   assert exact equality.
5. Run the transformer twice and require the second run to produce no diff.
6. Emit dynamic metrics that can be compared with the manifest compiler:
   discovered tickets, range expressions, edges added by expansion, and final
   sum of all `dependencies` array lengths.

## Required tests

- One en-dash range, one em-dash range, and multiple ranges in one declaration.
- Mixed ranges and singleton IDs.
- A prefixed range such as command or QA tickets.
- Reversed, cross-prefix, missing-endpoint, missing-interior-ID, and malformed
  ranges all fail without a partial write.
- Repeated singleton IDs and overlapping ranges fail instead of being
  deduplicated.
- Markdown/YAML disagreement fails.
- Idempotent second execution.

## Acceptance criteria

- [ ] No authoritative Markdown `Dependencies` value or YAML `dependencies`
      entry contains `U+2013` or `U+2014`.
- [ ] Markdown and YAML dependency lists are explicit, sorted, duplicate-free,
      and identical for every ticket.
- [ ] Every expanded ID resolves to a current executable ticket.
- [ ] Multiple ranges in a single declaration are all expanded.
- [ ] The final edge count equals the dynamically calculated sum of all YAML
      dependency-array lengths and the manifest compiler reports the same
      value.
- [ ] No acceptance check depends on a previously audited task, range, or edge
      count.
- [ ] A second expansion run produces no diff.
