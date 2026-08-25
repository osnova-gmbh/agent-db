# T06 — Refresh normative copies after upstream amendments

**Status:** Superseded by Sprint 001 ticket 001P
**Type:** Documentation
**Effort:** S
**Repository:** `agent-db`
**Dependencies:** Upstream cogit-core T03-T05 amendment chain on main

## User story

As an AgentDb developer, I want the in-repo normative copies to match the
upstream Proposal 012 documents so the implementation references the latest
authority including shared pools, principal access, and quota amendments.

## Context

- Sprint 001 ticket 001P replaces this split-document refresh with a
  byte-pinned copy of the consolidated canonical specification 1.1 and an
  external provenance manifest.
- `docs/normative/` contains byte-for-byte copies of the cogit-core Proposal
  012 documents as of before the T03 amendments.
- Once cogit-core T03-T05 land on `cogit-core/main`, these copies
  become stale.
- The normative-index documents the source mapping.

The acceptance criteria below are retained as historical intent and must not be
executed; 001P owns the replacement contract.

## Acceptance criteria

- [ ] Every file in `docs/normative/` matches the corresponding cogit-core
      source byte-for-byte.
- [ ] `docs/normative-index.md` timestamps the refresh.
- [ ] No functional code changes — documentation only.

## Implementation guidance

- Copy from `C:\cogit\cogit-core\docs\proposals\012-agent-db\` (or wherever the
  normative originals live after T03 lands).
- Verify with file hash comparison.
- This ticket cannot start until upstream cogit-core T05 records amendment
  closure on `cogit-core/main`.
