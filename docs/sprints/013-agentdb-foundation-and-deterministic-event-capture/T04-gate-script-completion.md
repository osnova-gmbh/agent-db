# T04 — Complete gate-slice-a to query live PG

**Status:** Blocked
**Type:** Execution
**Effort:** M
**Repository:** `agent-db`
**Dependencies:** T01

## User story

As a release gate runner, I want `scripts/validate-foundation.mjs` to connect to a live
PostgreSQL instance and verify all eight Slice A invariants programmatically so
the gate pass is reproducible and not dependent on individual test files.

## Context

- The current `validate-foundation.mjs` validates the release manifest JSON and runs
  `assertSecurityInvariants` against a stub (empty) snapshot.
- The actual PG catalog queries exist in `packages/db-core/src/audit/snapshot.ts`
  as `SECURITY_SNAPSHOT_QUERIES` but are not wired into the gate script.
- Individual Docker tests cover gates 2–7 but they run separately.

## Features

- Connect to PG using migrator credentials (or health role for read-only).
- Execute `SECURITY_SNAPSHOT_QUERIES` to collect a live snapshot.
- Run `assertSecurityInvariants` on the live snapshot.
- Verify migration state (count, checksums).
- Verify pool connectivity for each runtime role.
- Verify release manifest matches live state (PG version, pg-boss schema version).
- Print structured gate results (pass/fail per gate, total).

## Acceptance criteria

- [ ] `node scripts/validate-foundation.mjs` connects to the Compose instance and
      reports 8/8 gates.
- [ ] Any failing gate prints the gate ID and a diagnostic message.
- [ ] Exit code 0 only if all gates pass; non-zero otherwise.
- [ ] No deployment credentials (owner/migrator) are used for runtime checks.
- [ ] Works against a fresh stack (post-migration) with no special state.

## Testing

- [ ] Docker integration test: Compose up → migrate → provision → install queue
      → run `validate-foundation.mjs` → assert exit 0.
- [ ] Negative test: break one invariant → assert non-zero exit.

## Implementation guidance

- Import from built `packages/db-core/dist/` and `packages/queue-boundary/dist/`.
- Use `agentdb_health` role for the read-only catalog queries (it has
  `pg_read_all_stats` membership from role provisioning).
- Credential pattern: same `AGENTDB_PASSWORD_<role>` env vars.
- Keep the script self-contained (no test framework dependency).
