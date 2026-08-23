# T09 — Define the canonical producer and fidelity contract

**Status:** Ready
**Type:** Normative architecture
**Effort:** L
**Repository:** `cogit-core` (Proposal 012 authority)
**Dependencies:** None

## Goal

Define one vendor-neutral event contract before AgentDb, the Cogit SDK, runtime,
or coding-agent adapters implement incompatible producers.

## Required decisions

- Canonical envelope fields: event ID, schema version, source, producer version,
  tenant/principal, session, turn, execution, tool-call, correlation, causation,
  producer sequence, occurred/recorded timestamps, payload hash, and payload.
- Producer classes:
  - `cogit-sdk` — controlled loop, full fidelity;
  - `cogit-runtime` — transport/work lifecycle;
  - `hook-bridge` — documented vendor hook surface.
- Fidelity values: `full`, `tool-complete`, `partial`, `invalid`.
- Capability manifest and adapter-version rules.
- At-least-once delivery, idempotency, ordering, gap, retry, and terminal-session
  semantics.
- Size/redaction rules: large bodies become artifacts, secrets never enter
  normal event payloads.
- Batch-ingestion HTTP contract and scoped producer authorization.

## Acceptance criteria

- [ ] Proposal 012 schema, architecture, security, coordination, compatibility,
      and packaging documents agree on the contract.
- [ ] No vendor-specific event name appears in the canonical storage model.
- [ ] Unsupported hook coverage is explicit and cannot be labeled `full`.
- [ ] Hook failure/timeout/crash produces detectable incomplete fidelity.
- [ ] Agents and adapters receive HTTP credentials, never PostgreSQL credentials.
- [ ] Native SDK and hook producers can map fixtures into the same envelope.
- [ ] Cogit-core Sprint 013 T03/T04 are amended or superseded explicitly rather
      than creating a second authority.

## Verification

- Cross-walk Claude Code and Codex official hook events to canonical events.
- Cross-walk Cogit SDK model/tool/step/retry events to canonical events.
- Add positive, duplicate, out-of-order, missing-post, crash, and redaction
  normative test matrices.
- Validate all links and record `evidence/T09.md`.

## Hard stops

- Do not implement AgentDb tables or endpoints.
- Do not require an LLM to emit logging calls.
- Do not promise hidden reasoning or provider internals that hooks do not expose.
