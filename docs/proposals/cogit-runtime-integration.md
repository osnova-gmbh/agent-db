# Cogit Runtime integration

AgentDb's generated Python client now supports a real external Runtime worker.
The first supported path is a fresh run with UTF-8 text or JSON input and evidence,
each at most 65,536 bytes. AgentDb owns attempts, leases, executions, artifacts and
terminal results. Consumer agents and provider implementations remain in their own packages.

## Wire contract

| Runtime operation               | AgentDb operation                                                      |
| ------------------------------- | ---------------------------------------------------------------------- |
| Claim                           | `claimWork` with the pool worker credential                            |
| Fetch assigned input            | `getClaimArtifactContent` with current attempt authority               |
| Heartbeat / authority check     | `heartbeatAttempt` with claimed generation                             |
| Start execution                 | `startExecution`                                                       |
| Persist result or step evidence | `storeExecutionArtifact`                                               |
| Complete                        | `finishExecution`, then `completeAttempt` with finalized result digest |
| Fail                            | Persist failure evidence, finish execution, then `failAttempt`         |

The two new artifact operations derive tenant and execution access from the
authenticated claim. Workers cannot fetch arbitrary artifacts, choose a storage
path, supply another tenant, or lower the result classification. Evidence is
`restricted`. Bytes are hashed by the API and finalized in object storage;
the database records the artifact and execution evidence in one transaction.
Token rotation and execution completion are rechecked under row locks. Replays
with the same key and content return the same artifact; changed content conflicts.

The finish-execution response now includes `attemptId`, as its published
`ExecutionResource` schema requires. Migration 000111 installs these changes.

## Reproduce the packaged proof

Use sibling `agent-db`, `cogit-runtime`, and `cogit-agent-sdk` checkouts. Runtime's
integration workflow pins exact AgentDb and SDK commits and tests its own candidate.
The Python distribution source is `clients/python`; its import is `agentdb`.
`docs/release-manifest.json` records generated Python, TypeScript and OpenAPI
SHA-256 identities. No registry release is assumed.

1. In Runtime, run `uv sync --extra dev --locked`.
2. In AgentDb, run `pnpm install --frozen-lockfile`.
3. Set `COGIT_RUNTIME_CHECKOUT` to the absolute Runtime checkout path.
4. With Docker available, run `pnpm test:runtime`.

The proof runs packaged API/coordinator, PostgreSQL and MinIO, plus separate real
Python Runtime processes. It checks assigned input, heartbeat, execution/result
storage, duplicate query replay, expiration and replacement of an abandoned worker,
stale-credential rejection, persisted bytes after recreating all four containers,
and progress on another task. It accelerates only the abandoned lease in the disposable
database; the real coordinator expires and requeues it. Owned test resources are
removed afterwards. Ports 55519 and 18169–18171 must be free.

## Current limits

The Runtime adapter explicitly rejects task-only claims, combined run/task claims,
resume/checkpoint operations, binary or larger artifacts, worker-initiated cancellation,
and model budget requests. This proof does not establish readiness for every consumer
workflow. Model calls requiring the unsupported budget operation stop before spending.
Server cancellation still fences the worker through heartbeat rejection.

HTTP requests have a finite socket timeout and do not follow redirects. Runtime
surfaces uncertain mutations for reconciliation instead of blindly retrying them.
Integrate production consumers next in their own repository, justifying any additional
generic AgentDb feature with a concrete failing operation.
