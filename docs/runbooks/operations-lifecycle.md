# Start, stop, upgrade, and rollback

Every command reads `infra/compose/agentdb.env` (or the file named by `--settings`) and derives
the stack's names from the naming module; see `docs/runbooks/install.md`.

## Start

Shared install:

```text
node scripts/agentdb.mjs start
```

Disposable integration stack (stack `agentdb-test-my-suite-<id>`, labelled `purpose=test`):

```text
AGENTDB_STACK=agentdb-test-my-suite-<id> AGENTDB_PURPOSE=test node scripts/agentdb.mjs start
```

Wait for API and coordinator `/ready` on their probe ports. Migration runs once via the migrator service before API and coordinator start.

## Stop

```text
node scripts/agentdb.mjs stop
```

Stop does not remove volumes. Canonical state and artifact bytes remain on disk.

## Upgrade

1. Stop API and coordinator: `node scripts/agentdb.mjs stop`.
2. Pull or rebuild the pinned service image and PostgreSQL 17 image (`agentdb-service:<tag>`,
   `agentdb-db:<tag>`; set `AGENTDB_IMAGE_TAG`).
3. Run migrator only: `node scripts/agentdb.mjs compose -- run --rm migrator`.
4. Start API and coordinator: `node scripts/agentdb.mjs start`.
5. Run `node scripts/agentdb.mjs verify` and compare `docs/release-manifest.json` surfaces.

An install from before T2144 is migrated from `.env.standalone` into `agentdb.env` by the first
command and keeps its names; `start` removes its old `postgres` container as an orphan and starts
the `db` service on the same volume.

Rollback when migration already applied requires restoring from backup; forward-fix migrations are the supported correction path.

## Rollback

1. Stop the stack.
2. Restore PostgreSQL and object-store state using `docs/runbooks/backup-restore-freeze.md`.
3. Pin the previous service image digest recorded beside the backup.
4. Start with `AGENTDB_RECOVERY_MODE=freeze`, reconcile, then unfreeze.

Rollback without a verified backup is unsupported.

## Cleanup

Disposable stacks must remove their resources:

```text
node scripts/agentdb.mjs reset --confirm
node scripts/agentdb.mjs cleanup agentdb-test-my-suite-<id>
```

`cleanup` removes containers, volumes and networks by label. It accepts only a disposable stack
name (`agentdb-dev-`, `agentdb-e2e-`, `agentdb-test-` or `agentdb-proof-`), asks Docker for
resources with `agentdb.repository=agent-db`, that owner and `agentdb.cleanup-permitted=true`,
and checks each resource's own labels again before removing it. An install
(`cleanup-permitted=false`) or a resource without the labels is never removed.

CI and integration tests call `pnpm compose reset` in `always()` steps so failures still tear down volumes.
