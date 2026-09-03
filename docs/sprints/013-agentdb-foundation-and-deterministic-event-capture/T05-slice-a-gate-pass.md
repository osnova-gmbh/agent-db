# T05 — Run full 8-gate suite end-to-end

**Status:** Blocked
**Type:** Verification
**Effort:** L
**Repository:** `agent-db`
**Dependencies:** T01, T02, T03, T04

## User story

As the Cogit platform owner, I want a single authoritative run that proves all
eight Slice A gates pass against one fresh Compose stack so the repository can
be published and integrated.

## Context

- The Factory run never executed a unified gate pass.
- Individual tests prove gates in isolation; this ticket proves them together.
- The stop-handoff doc (`docs/db/factory-run-mt25q92i-stop-handoff.md`) explicitly
  states: "Do not declare Slice A complete from task, group, or LLM evaluator
  results alone."

## Features

- One script or test that, from a clean state:
  1. `docker compose up -d` (fresh PG 17);
  2. provisions all ten roles;
  3. hardens the database;
  4. runs core migrations;
  5. installs queue schema;
  6. starts API and coordinator with scoped pools;
  7. verifies probe readiness;
  8. runs `validate-foundation.mjs` (all 8 gates);
  9. tears down cleanly.
- Produces a structured evidence file.

## Acceptance criteria

- [ ] A single command from repo root produces pass/fail for all 8 gates.
- [ ] The run uses a fresh Docker volume (no leftover state).
- [ ] API and coordinator connect with their declared credentials.
- [ ] Evidence records: gate results, migration checksums, role snapshot,
      release manifest, commit SHA, timestamp.
- [ ] Exit 0 only if 8/8 pass.

## Testing

This ticket IS the test. The evidence file is the proof.

## Implementation guidance

- Can be a dedicated `scripts/run-slice-a-gates.mjs` or a vitest file with a
  single large describe block (like `queue-install.test.ts` but covering all).
- Use isolated Compose project name and port to avoid conflicts.
- Record evidence in
  `docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/evidence/T05.md`.
- After this passes, Slice A is gate-ready for publication (T08/T10 equivalent).
