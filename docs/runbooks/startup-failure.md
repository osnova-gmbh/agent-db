# Startup failure

Use this runbook when API or coordinator processes fail to start, crash immediately, or never reach readiness.

## Symptoms

- Process exits before binding probes or metrics.
- `GET /health` or `GET /ready` never succeeds.
- Logs show configuration validation failures or dependency probe errors.

## Immediate checks

1. Confirm Node 22 and workspace dependencies are installed:

```text
node -v
pnpm install --frozen-lockfile
```

2. Run repository validation without starting services:

```text
pnpm typecheck
pnpm lint
pnpm test:unit
```

3. Inspect structured logs for the failing service. Look for `operation`, `outcome`, and redacted dependency diagnostics. Do not paste credentials, tokens, or tenant identifiers into tickets.

4. Hit local probes when a process is running:

```text
curl -sS http://127.0.0.1:<probe-port>/health
curl -sS http://127.0.0.1:<probe-port>/ready
```

Readiness should distinguish core database, queue, object store, authentication metadata, compatibility surfaces, and recovery freeze state.

## Common causes

- Missing or invalid database, queue, object-store, or authentication configuration.
- PostgreSQL or pg-boss not reachable from the service network.
- Migration head or component-version drift blocking readiness.
- Recovery freeze rejecting dispatch paths while operators expect normal traffic.

## Recovery

1. Restore mandatory configuration from the deployment secret store.
2. Verify PostgreSQL and queue connectivity with repository role checks:

```text
pnpm check:roles
```

3. Re-run migrations only through the dedicated migrator path when schema drift is suspected.
4. Restart the affected process after dependencies are healthy.
5. Confirm metrics export and structured logs resume without sentinel secrets or artifact bodies.

Packaged `agentdb api`, `agentdb coordinator`, and Compose one-shot startup are planned for Sprint 014; until those ship, use the current service entry points and repository scripts above.
