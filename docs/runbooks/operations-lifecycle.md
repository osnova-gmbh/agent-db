# Start, stop, upgrade, and rollback

## Start

Stable operator stack:

```text
node scripts/hndb.mjs start --stable
```

Disposable integration stack:

```text
COMPOSE_PROJECT_NAME=hndb-test-my-suite-<id> node scripts/hndb.mjs start
```

Wait for API and coordinator `/ready` on their probe ports. Migration runs once via the migrator service before API and coordinator start.

## Stop

```text
node scripts/hndb.mjs stop --stable
```

Stop does not remove volumes. Canonical state and artifact bytes remain on disk.

## Upgrade

1. Stop API and coordinator: `node scripts/hndb.mjs stop --stable`.
2. Pull or rebuild the pinned service image and PostgreSQL 17 image.
3. Run migrator only: `docker compose -f infra/compose/standalone.yaml --env-file infra/compose/.env.standalone run --rm migrator`.
4. Start API and coordinator: `node scripts/hndb.mjs start --stable`.
5. Run `node scripts/hndb.mjs verify --stable` and compare `docs/release-manifest.json` surfaces.

Rollback when migration already applied requires restoring from backup; forward-fix migrations are the supported correction path.

## Rollback

1. Stop the stack.
2. Restore PostgreSQL and object-store state using `docs/runbooks/backup-restore-freeze.md`.
3. Pin the previous service image digest recorded beside the backup.
4. Start with `AGENTDB_RECOVERY_MODE=freeze`, reconcile, then unfreeze.

Rollback without a verified backup is unsupported.

## Cleanup

Disposable stacks must remove labeled resources:

```text
node scripts/hndb.mjs reset --confirm
```

CI and integration tests call `pnpm compose reset` in `always()` steps so failures still tear down volumes.
