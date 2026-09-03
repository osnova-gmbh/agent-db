# Backup, restore, freeze, and artifact hash verify

Clean CI checkouts are the `pnpm verify:pristine` precondition. Product CI does not dirty the tree; `pnpm verify` compares pre/post worktree state. Run `pnpm verify:pristine` on a clean checkout before release.

## Backup

Use the repository helper or raw Compose exec:

```text
node -e "import('./scripts/backup-restore.mjs').then(m => m.backupPostgres({ outputPath: 'backup.sql' }))"
```

Or manually:

```text
docker compose -p <project> exec -T postgres pg_dump -U agentdb_local -d agentdb --no-owner --no-acl > backup.sql
```

Store the dump with the matching object-store directory. Record `docs/release-manifest.json` six-surface values beside the dump.

## Restore

1. Start a new empty volume and provision roles, or use `startRestoredStack` / `restoreIntoEmpty` from `scripts/backup-restore.mjs` in automation.
2. Replay the dump as the Postgres superuser:

```text
node -e "import('./scripts/backup-restore.mjs').then(m => m.restoreDump({ dumpPath: 'backup.sql' }))"
```

Or manually:

```text
docker compose -p <project> exec -T postgres psql -U agentdb_local -d agentdb -v ON_ERROR_STOP=1 < backup.sql
```

3. Start API and coordinator with `AGENTDB_RECOVERY_MODE=freeze`.
4. Confirm `GET /ready` returns `dispatchFrozen: true`.
5. Reconcile outbox, queue jobs, and unknown actions before unfreeze.

## Freeze and unfreeze

`AGENTDB_RECOVERY_MODE=freeze` is the startup freeze. `/ready` reports `dispatchFrozen: true`. New queries, worker claims, action dispatch, and timer release return 503.

`POST /v1/admin/recovery/unfreeze` is platform-admin only and succeeds only when:

- no expired publishing or maintenance lease remains
- each pending semantic dispatch has zero or one live queue job
- published outbox rows have delivery evidence
- every `dispatching` or `unknown` action has a reconciliation disposition

After unfreeze, `/ready` reports `dispatchFrozen: false` and dispatch paths accept work.

## Hash-verify artifacts

For each `core.artifacts` row, read the object-store bytes and compare SHA-256 to the committed digest. Reject restore if any live handle mismatches. Expired upload leases must not finalize a replacement that cleanup already claimed.
