# Offline preparation for internal-network migration validation

The prepared internal-network run passed on 3 December 2026; see the result below.
The preparation command itself makes no Docker or host-setting changes. Test code
and configuration only; no production code or prompts change. Bounded T02-owned
sandbox tests are now authorized by the user's standing rules; preserve the
specific resource, time, isolation and cleanup limits for each run.

## Prepare and inspect

With the already installed Node/pnpm dependencies and `COREPACK_ENABLE_NETWORK=0`:

```powershell
node scripts/prepare-messaging-migration-validation.mjs
```

This creates a new `.verification/t02-internal-migrations-*` snapshot without
deleting or replacing earlier artifacts. It uses the installed Vite dependency's
esbuild; no package installation, image build or download occurs. `validate.cjs`
bundles the current production `runCoreMigrations`, role provisioner, discovery
and checksum code with the installed pure-JavaScript PostgreSQL driver. Optional
`pg-native` remains external and is not used. Only migration SQL, the release
manifest, bundle, provenance and generated Compose JSON enter the snapshot.
No `.env`, source checkout, Docker socket or credential file is mounted.

Preparation automatically runs the bundle's `--check` mode without a database.
It verifies bundle/manifest hashes, the baseline and current migration inventories
and normalized checksums. Provenance records the Git revision, source-input hashes
and esbuild version. After committing source changes, prepare a final snapshot
and record that path and its provenance. Never execute an older pre-commit snapshot.

The focused unit file `tests/workspace/messaging-migration-validation.unit.test.ts`
checks the real bundle, rejects modified baseline SQL, rejects execution without
its explicit guard, and verifies the isolated resource configuration.

## Bounded execution plan

Exactly two containers, both from locally cached immutable images:

| Service   | Image ID                                                                  | CPU | RAM and memory-plus-swap |
| --------- | ------------------------------------------------------------------------- | --- | ------------------------ |
| postgres  | `sha256:f66ab5bd517e8205a41ea4f87dcba966fa90e237ed5fbade7cc2de9018254d84` | 0.5 | 640 MiB                  |
| validator | `sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d` | 0.5 | 384 MiB                  |

Combined limit: 1 CPU/1 GiB, no extra swap. Both have 128-PID limits and restart
disabled. The validator uses a read-only filesystem, unprivileged user, dropped
capabilities, no-new-privileges, a read-only snapshot and 32 MiB temporary memory.
PostgreSQL uses only a new named data volume. No host ports are published.
The validator connects to fixed service name `postgres:5432` on the isolated
network, bypassing host port publication entirely.

- Project: `agentdb-test-t02-internal-migrations-isolated`.
- Network: `agentdb-test-t02-internal-migrations-isolated-network`, internal `10.253.240.0/28`.
- Volume: `agentdb-test-t02-internal-migrations-isolated-db`.
- Both services and named resources carry `board.thread=T02`, `com.cogit.thread=T02` and
  `com.cogit.purpose=messaging-migration-validation`, plus Compose ownership labels.

Immediately before an approved run, require these names to be unused and the
private /28 not to overlap Docker subnets or specific host routes. Inspect the
cached image IDs. Abort on a conflict; do not prune, reuse existing data, change
host settings, relax isolation or automatically choose another network.

The supervising process supplies a fresh synthetic `T02_FIXTURE_PASSWORD` only
in its child environment, never printed or written to disk. The validator creates
synthetic role authentication internally and never logs provisioning SQL or raw
driver errors. No real credentials or existing roles are changed. Capture Compose
config privately, then assert two services, exact images, no build/pull/ports,
caps, internal network and mount restrictions. Do not display raw resolved config.

The approved execution command would be:

```powershell
docker compose -f <recorded-snapshot>/compose.json up --no-build --pull never --abort-on-container-exit --exit-code-from validator
```

Run only under a supervisor with a 180-second process-tree deadline and 60 seconds
reserved for cleanup (four minutes total). The validator has its own 120-second
execution deadline after startup, five-second connection timeout and 30-second
statement/query limits. No retry is authorized by preparation. On failure, report
the safe phase, code and migration identity rather than raw SQL or authentication.

Cleanup is part of the future execution approval: stop only the spawned process
tree; verify each resource's exact name and ownership labels, then remove only
that invocation's two containers, volume and network. Assert all are absent and
record elapsed time and disk free space. Do not delete the prepared snapshot.
If the supervisor cannot verify ownership, stop and report instead of deleting.

## Assertions and evidence boundaries

The runner refuses a database with an existing migration ledger. It provisions
synthetic fixture roles, applies the real corpus through 223, then uses the same
production runner to apply exactly 224 and 225. Assertions cover:

- Earlier ledger identities, checksums and timestamps remain unchanged.
- Full ledger and all six component versions match the current release manifest.
- Claim SDK and schema compatibility match the manifest.
- Replay applies nothing and preserves the entire ledger.
- Ledger update/deletion guards and component ownership/public/API/coordinator/
  queue-role permission guards remain effective.

This is a focused runner integration check, not the entire PostgreSQL test suite.
The existing broader migration test remains available. No queue service, live
messaging, model behavior, real mailbox or financial provider runs here.
Preparation and host-side bundle checks do not prove Linux container execution
or database migration success; the actual run result must be recorded separately.

## Verified execution on 3 December 2026

Source revision `19e555e72563039b3c0bea67031e431749efbf1d`, snapshot
`.verification/t02-internal-migrations-9jkK0x`: the validator exited zero and
reported `result: passed`. The real runner applied exactly migrations 224 and
225 after bootstrapping through 223. Earlier ledger entries were unchanged,
replay applied nothing, readiness matched all six manifest components, claim
compatibility matched, and ledger/permission guards passed.

The supervisor inspected both containers' `board.thread=T02` labels and actual
0.5-CPU caps with 640/384 MiB memory limits. The private internal /28 and unused
resource names were checked before creation; no host ports or downloads were used.
Both containers, the named volume and network were verified absent after cleanup.
Total execution and cleanup took 17.31 seconds, with no timeout or retry.

This establishes isolated PostgreSQL migration execution. It does not establish
live gateway/native-agent exchange, real model behavior or provider execution.
