# Portable process-tree cleanup and literate first-run README

## Problem

The API/coordinator shells are non-serving process shells that must start,
stay alive, and stop cleanly without leaking child processes or Docker
containers. Earlier lifecycle tests only asserted a single start/stop cycle
and had no portable way to prove that a leaked descendant process tree was
actually torn down. On Windows there is no POSIX `SIGTERM`/`SIGKILL`, so a
naive `process.kill(pid, 'SIGKILL')` cannot terminate a process and its
children. Separately, the README quickstart listed commands that were not
mechanically tied to executable behavior, so a stale or invented command
could drift silently.

## Solution

- Added `scripts/process-guard.mjs`, a small portable helper module:
  - `pidAlive(pid)` — liveness probe via `process.kill(pid, 0)`.
  - `killTree(pid)` — on Windows uses `taskkill /PID <pid> /T /F` to
    terminate the process and its entire descendant tree; on POSIX uses
    `process.kill(pid, 'SIGKILL')`. This is the portable tree-kill.
  - `leakedPids(before, after)` — returns pids in `after` that were not in
    `before` and are still alive.
  - `snapshotComposeContainers(env)` / `leakedComposeContainers(before, after)`
    — snapshot and diff Docker containers filtered by the
    `com.docker.compose.project=agentdb-slice-a` label, so leak checks are
    scoped to this Compose project rather than comparing all host containers.
  - `SHUTDOWN_TIMEOUT_MS` — the hard shutdown timeout (10s).
- Extended `tests/workspace/shell-lifecycle.unit.test.ts`:
  - Repeated start/stop cycles for both shells assert no leaked pids and no
    leaked Compose containers after every cycle.
  - A negative case proves the leak detector fails when an intentional leaked
    child remains.
  - A descendant-tree case proves `killTree` terminates a grandchild, not just
    the parent.
  - `afterEach` runs `killTree` on every tracked pid, so cleanup always runs
    even when an assertion throws (the `finally`-equivalent guarantee).
- Added `tests/workspace/literate-readme.static.test.ts`:
  - Extracts every fenced block from the README and asserts each executable
    `text` fence is covered; the non-runnable success line is explicitly
    marked `illustrative`.
  - Asserts the JSON lifecycle samples in the README match
    `formatLifecycleEvent` output exactly.
  - Executes the documented `compose.mjs` usage line (no-arg) and asserts the
    usage error, without re-running the expensive `pnpm verify`.
- Updated `README.md`:
  - Documents the IPC `shutdown` control message as the Windows stop path
    (a hidden `shell:false` child does not receive SIGINT).
  - Documents the portable Compose PG17 `up` / `query` / `reset` commands.
  - Documents the expected `Unsupported engine` warning under
    `.npmrc` `engine-strict=false`.
  - Keeps the honest claim: shells are non-serving, no HTTP, pools, probes,
    migrations, or final readiness.
- Registered `tests/workspace/literate-readme.static.test.ts` in
  `scripts/gate-manifest.json` under the `test` gate, preserving the single
  root `pnpm verify` owner.

## Configuration

- `scripts/process-guard.mjs` — `COMPOSE_PROJECT = 'agentdb-slice-a'`,
  `SHUTDOWN_TIMEOUT_MS = 10_000`.
- `scripts/gate-manifest.json` — `test` gate now includes
  `tests/workspace/literate-readme.static.test.ts`.

## Limitations

- `killTree` on Windows relies on `taskkill` being on `PATH`; it is present on
  all supported Windows builds.
- The Compose leak check requires Docker to be present; when Docker is missing
  `snapshotComposeContainers` returns an empty snapshot and the leak assertion
  is vacuous (the shells themselves never start containers).
- The shells bind no ports in Sprint 1, so the tests assert no leaked
  processes/containers rather than running fragile global port diffs.

## Implementation

- `scripts/process-guard.mjs` — new portable PID/container guard helpers.
- `tests/workspace/shell-lifecycle.unit.test.ts` — repeated-cycle, negative, and
  descendant-tree leak tests.
- `tests/workspace/literate-readme.static.test.ts` — README fence coverage and
  executable compose usage check.
- `README.md` — IPC stop path, Compose usage, engine warning, honest claims.
- `scripts/gate-manifest.json` — registered the literate-readme test.
