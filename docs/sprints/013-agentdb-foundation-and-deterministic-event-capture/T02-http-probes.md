# T02 — Add HTTP health/readiness/version probes

**Status:** Blocked
**Type:** Execution
**Effort:** M
**Repository:** `agent-db`
**Dependencies:** T01

## User story

As a deployment operator, I want the API and coordinator to expose HTTP probe
endpoints so orchestrators (Compose, Kubernetes, ACA) can determine service
health and readiness.

## Context

- `07-packaging-and-roadmap.md` §7 requires health/readiness/version probes.
- Slice A gate 1 requires "becomes ready" — that means a readiness probe passes.
- No HTTP server exists in the services yet.

## Features

- Minimal HTTP server (Node `http` module or lightweight framework) bound to a
  configurable port.
- Three probe endpoints:
  - `GET /health` — process alive (always 200 after startup).
  - `GET /ready` — both pools can execute `SELECT 1` (200/503).
  - `GET /version` — returns release manifest dimensions as JSON.
- Structured JSON responses.

## Acceptance criteria

**Usage**

- [ ] API and coordinator each serve probes on their respective ports.
- [ ] `/ready` returns 503 until both pools successfully connect.
- [ ] `/version` returns the same dimensions as `docs/release-manifest.json`.

**Performance**

- [ ] Probe response time < 100ms under normal conditions.
- [ ] Pool health check uses a simple `SELECT 1`, not a full schema query.

**Security**

- [ ] No credential or connection string in probe responses.
- [ ] Probe port is separate from any future API port (or same with path prefix).

**Integration**

- [ ] Lifecycle JSON still emits on start; probes start after pools connect.
- [ ] Docker integration test: start stack → poll `/ready` → assert 200.
- [ ] Service exits cleanly after SIGTERM even with probe server running.

## Testing

- [ ] Unit test: probe handler returns correct status codes for pool-up/pool-down.
- [ ] Docker integration test: Compose up → services start → `/ready` 200 →
      stop pool → `/ready` 503 → shutdown.

## Implementation guidance

- Use Node `http.createServer` — no framework dependency for probes.
- Port from env: `AGENTDB_API_PROBE_PORT` / `AGENTDB_COORDINATOR_PROBE_PORT`.
- Wire pool-health into the readiness check created in T01.
- Update `services/*/src/main.ts` to boot probes after pools.
