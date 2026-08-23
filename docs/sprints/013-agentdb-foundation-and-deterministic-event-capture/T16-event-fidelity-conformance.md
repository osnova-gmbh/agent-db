# T16 — Prove SDK and hook event fidelity

**Status:** Blocked
**Type:** Independent verification
**Effort:** L
**Repository:** Cross-repository verification worktree
**Dependencies:** T12, T13, T15

## Goal

Independently prove that the Cogit SDK and supported hook adapters produce the
canonical event streams they claim, and that incomplete coverage is detected.

## Deliver

- Shared scenario corpus: prompt, model call, tool success/failure, parallel
  tools, retry, cancellation, subagent, compaction, crash, resume, and stop.
- Expected canonical event graphs with ordering/correlation assertions.
- Fidelity classifier implementing T09.
- Gap/reconciliation report per session and producer version.

## Acceptance criteria

- [ ] SDK scenarios satisfy every mandatory `full` event.
- [ ] Claude Code/Codex satisfy every capability they advertise.
- [ ] Hook sessions are labeled `tool-complete`, not `full`, unless T09's full
      contract is actually met.
- [ ] Missing pre/post, hook failure, timeout, crash, and unsupported event each
      downgrade or invalidate fidelity exactly as specified.
- [ ] Duplicate delivery does not duplicate canonical events.
- [ ] Cross-producer fields and semantics match; vendor-only extras remain
      namespaced.

## Verification

- Use independent test fixtures and reviewer, not producer self-reports.
- Store event hashes, capability manifests, AgentDb queries, and results in
  `evidence/T16.md`.
- Stop and report any undocumented vendor gap instead of weakening the contract.
