# agent.db

**give agents work they can pick up after a restart.**

agent.db keeps the task, its inputs and its history in PostgreSQL. if a worker
disconnects, another can take over when the lease expires. if a decision needs
a person, the run can wait.

| stage     | what happens                                                                    |
| --------- | ------------------------------------------------------------------------------- |
| intake    | matching receipts point to the same run within a tenant and namespace.          |
| dispatch  | pg-boss delivers work. PostgreSQL 17 holds the authoritative state in `core`.   |
| execution | workers claim attempts and record results against the current lease.            |
| handoff   | addressed messages route work to a registered agent or an external destination. |

[client and worker guide](docs/integration.md) · [operations](docs/operations.md) · [contracts](contracts/)

---

## quickstart

use Node.js 24.6 or later within 24, pnpm 10.28.0 and Docker Engine.
an `Unsupported engine` warning means you should check the Node version first.

### install and verify

```text
pnpm install --frozen-lockfile
pnpm verify
```

pnpm verify builds the workspace and runs the full gate, including Docker tests.
look for this line and the report in `.verification/gate-report.json`.

```illustrative
verification ok
```

### run a disposable stack

from a clean checkout, start the api, coordinator, database and object store.
the trial creates its own credentials. reset deletes the trial data.

```sh
pnpm build
node scripts/local-e2e.mjs start trial
```

with a prepared cohort receipt and [model settings](docs/operations.md#local-evaluation)
in the current directory, publish the installation before launching a worker.

```sh
node scripts/local-e2e.mjs publish trial ./prepared.json ./model.json
```

follow the [worker walkthrough](docs/operations.md#local-evaluation) for provider access and task inspection.
when finished, run `node scripts/local-e2e.mjs reset trial`.

### connect a worker

- **admit once.** reuse the tenant, namespace and `contentSha256` on retry. keep configuration and retry policy fixed. [processing contract](docs/integration.md#durable-processing)
- **dispatch.** install `action.execute`, finalize the input artifact and pass its `inputArtifactId` and `inputSha256` on the current attempt. the provider keeps dispatch tokens. [provider bridge](docs/integration.md#provider-dispatch)
- **route across installations.** register the recipient and grant scoped message access. reuse the message id and intent on retry. [addressed messaging](docs/integration.md#addressed-messaging)
- **extend.** implement `validate` and `acceptOrInspect` in the host for external recipients. use the [hook compiler](packages/hook-compiler/README.md) for hooks.

### run individual services

after provisioning roles and migrations per the [runbook](docs/operations.md), set
`AGENTDB_PASSWORD_<role_name>` for each service's core and queue roles.
configure `AGENTDB_PG_HOST`, `POSTGRES_HOST_PORT` and `POSTGRES_DB` for the database.
set `AGENTDB_API_PROBE_PORT` and `AGENTDB_COORDINATOR_PROBE_PORT` to distinct ports.
run each command in its own terminal after building.

```sh
pnpm --filter @agentdb/api start
pnpm --filter @agentdb/coordinator start
```

operational HTTP probes expose `GET /health`, `GET /ready` and `GET /version`.
readiness returns 503 if either pool or a required compatibility check fails.
stop with Ctrl+C. hidden Windows children use the IPC control message `shutdown`.

```json
{"event":"startup","service":"api","state":"running","serving":false}
{"event":"shutdown","service":"api","state":"stopped","serving":false}
```

### check postgres in isolation

use a disposable volume. this checks the base image before roles and migrations.
reset removes the local database.

```text
node scripts/compose.mjs up
node scripts/compose.mjs query "select version(), current_database(), current_user"
node scripts/compose.mjs reset
```

### patch and test

branch from current `origin/staging`. keep the push hook enabled.
run the affected tests before committing, then check the committed diff.

```sh
git config core.hooksPath .githooks
pnpm exec vitest run tests/workspace/literate-readme.static.test.ts
pnpm check:staging
```

push the feature branch and open a PR with `gh pr create --base staging`.
require `staging-checks` before merge. see [branch rules](AGENTS.md) for promotion.

### implementation authority

[`docs/agentdb-build-spec.md`](docs/agentdb-build-spec.md) is the active implementation specification.
[Specification 1.1](docs/normative/agent.db%20--%20full%20spec.md) remains
background and adjudicates product meaning only when the build spec is silent.
It does not add release scope. see the [normative index](docs/normative-index.md) for roles and policies.
