# Decision sanrnpvq: real API/pg-boss trial preparation

Starting revision: `817aed5ffd188fa4512ec9872081b829a3aff988`.
The requested trial is in scope. It must use actual PostgreSQL, pg-boss and the
HTTP API; SQLite or mocked transport cannot establish those behaviors.

## Executed independent preparation

```sh
env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock info --format '{{.ServerVersion}}'
env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock build -t agentdb-postgres:17 infra/postgres
corepack pnpm exec prettier --write tests/workspace/mixed-queue-recovery.postgres.test.ts tests/workspace/ci-suite-wiring.meta.test.ts
corepack pnpm exec eslint tests/workspace/mixed-queue-recovery.postgres.test.ts
corepack pnpm build
```

All exited 0. Managed Docker server: 29.9.2. The repository's pinned PostgreSQL
image built successfully; image ID
`sha256:4ad81f72475d54834d03eb3e643dbc2dcf85bfbe543a5480aa1436facf774632`.
Image preparation creates no database and applies no schema migrations.

## Concrete real regression prepared

`tests/workspace/mixed-queue-recovery.postgres.test.ts` uses the existing real
HTTP/API/pg-boss/PostgreSQL stack in a fresh random task-specific Compose
project, volume, network and free loopback ports. It rejects the existing-
deployment opt-in. It does not call withOnlyFixtureDispatch, makeDue, expiry
helpers or direct job mutation SQL. Queries in the new test are read-only;
processing changes go through supported APIs. No model, booking or provider
operation is executed.

The scenario first admits/claims/reviews the eligible synthetic item alone.
After that attempt settles it admits two externally held synthetic items,
requeues the eligible item through the tenant API, reads real dispatch/job
metadata, checks retained queue ownership and rejects worker selectors through
HTTP. One ordinary claim must acquire the first externally held job; the
scenario verifies only one active attempt and zero financial actions, records
actual priorities/timestamps, and destroys its task-owned fixture afterward.
External holds are annotations, not invented persisted hold powers.

The exact test-file inventory was updated from 259 to 260. Only test code and
this preparation document changed; no production implementation, permissions,
invoice policy or prompt changed. There is still no implemented recovery fix.

## Pending authorization boundary

The original task explicitly prohibited applying migrations, and decision
63phbqhc expressly preserved that prohibition. This decision asks to execute the
trial but does not expressly waive that earlier restriction. A focused question
was submitted asking whether core and pg-boss migrations may be applied **only**
to the new disposable cloud test database. Until an answer authorizes it, the
migration-dependent regression is prepared but **NOT RUN**. Elapsed time and a
preselected answer are not authorization.

Pending command, not executed:

```sh
env -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH DOCKER_HOST=unix:///var/run/docker.sock corepack pnpm exec vitest run --project postgres tests/workspace/mixed-queue-recovery.postgres.test.ts --reporter verbose
```

The prior 31 scoped passes, doubled-transport limits and historical process-tree
failure are retained as prior evidence, not relabeled as this real trial's
result. No real API/job-ordering/requeue runtime result is claimed yet. Live
resident systems, real accounts, financial writes, hold-authority changes,
merging and deployment remain prohibited regardless of test-schema permission.
