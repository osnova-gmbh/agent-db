# Backup, restore, freeze, and artifact hash verify

Clean CI checkouts are the `pnpm verify:pristine` precondition. Product CI does not dirty the tree; `pnpm verify` compares pre/post worktree state. Run `pnpm verify:pristine` on a clean checkout before release.

## Backup

PostgreSQL and artifact bytes are backed up separately. The standalone install stores
artifact bytes with the filesystem backend (`AGENTDB_ARTIFACT_STORE=filesystem`) in the
artifact directory `AGENTDB_ARTIFACT_ROOT` (`/var/lib/agentdb/artifacts` on the
`artifact_files` volume). S3-compatible storage (`AGENTDB_ARTIFACT_STORE=s3`) stays
available for deployments that use an external bucket.

PostgreSQL (no owner/ACL; reapply catalog on restore):

```text
node -e "import('./scripts/backup-restore.mjs').then(m => m.backupPostgres({ outputPath: 'backup.sql' }))"
```

Artifact directory (filesystem backend): take the copy while API and coordinator are
stopped or frozen, so no upload finalizes during the copy. Archive the whole directory and
keep owner and mode (the service user `agentdb`, uid 10001, mode `0700`):

```text
docker run --rm --user 0:0 --entrypoint tar -v hndb_artifact_files:/artifacts:ro -v "$PWD":/backup agentdb-service:local -C /artifacts --numeric-owner -cpf /backup/artifacts.tar .
```

Use the volume name from `AGENTDB_ARTIFACT_VOLUME` and the image from
`AGENTDB_SERVICE_IMAGE` when they are not the defaults.

S3-compatible bucket (`AGENTDB_ARTIFACT_STORE=s3`):

```text
node -e "import('./scripts/backup-restore.mjs').then(async m => { const manifest = await m.backupObjectStore({ endpoint: process.env.AGENTDB_OBJECT_STORE_ENDPOINT, bucket: process.env.AGENTDB_OBJECT_STORE_BUCKET, region: 'us-east-1', accessKeyId: process.env.AGENTDB_OBJECT_STORE_ACCESS_KEY, secretAccessKey: process.env.AGENTDB_OBJECT_STORE_SECRET_KEY, forcePathStyle: true }); console.log(JSON.stringify(manifest)); })"
```

Store the dump beside the artifact archive or object-store manifest. Record `docs/release-manifest.json` six-surface values beside the backup evidence.

## Restore

1. Start a new empty PostgreSQL volume and provision roles (`restoreIntoEmpty` / `startRestoredStack` in tests).
2. Replay the dump as the Postgres bootstrap user:

```text
node -e "import('./scripts/backup-restore.mjs').then(m => m.restoreDump({ dumpPath: 'backup.sql' }))"
```

3. Reapply least-privilege ownership and grants (`reapplySecurityCatalog`). Do not use blanket runtime grants or leave superuser-owned objects.
4. Restore artifact bytes: for the filesystem backend, extract the archive into a new, empty
   artifact volume with `--numeric-owner -p` so the `agentdb` owner and `0700` mode stay;
   for S3, restore from the backup manifest into a separate bucket (`restoreObjectStore`).
5. Compare security catalog, commitment snapshots, component versions, migration ledger, and event stream heads while frozen.
6. Start API and coordinator with `AGENTDB_RECOVERY_MODE=freeze` only after `core.enter_recovery_freeze()` reports `mode = freeze`.
7. Confirm `GET /ready` returns `dispatchFrozen: true` before accepting work.
8. Reconcile outbox, queue jobs, and unknown actions before unfreeze.
9. Verify every referenced artifact byte length and SHA-256 against restored artifact bytes.

## Freeze and unfreeze

`AGENTDB_RECOVERY_MODE=freeze` is the startup freeze. `/ready` reports `dispatchFrozen: true` when `core.recovery_state.mode = freeze`. New queries, worker claims, action dispatch, and timer release return 503.

`POST /v1/admin/recovery/unfreeze` is platform-admin only and succeeds only when:

- no expired publishing or maintenance lease remains
- each pending semantic dispatch has zero or one live queue job
- published outbox rows have delivery evidence
- every `dispatching` or `unknown` action has a reconciliation disposition

After unfreeze, `/ready` reports `dispatchFrozen: false` and dispatch paths accept work without duplicating prior effects.

## Hash-verify artifacts

For each finalized `core.artifact_uploads` row, read the stored artifact bytes (artifact directory or bucket) and compare SHA-256 and size to the committed artifact row. Reject restore when any live handle mismatches. Expired upload leases must not finalize a replacement that cleanup already claimed.

## Isolation proof

Restored API and coordinator must use distinct core credentials (`agentdb_api` vs `agentdb_coordinator`). The API credential must not execute coordinator maintenance functions such as `core.cmd_claim_maintenance`.
