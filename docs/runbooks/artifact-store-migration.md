# Moving artifacts between the filesystem and S3

AgentDB stores artifact bodies outside PostgreSQL. PostgreSQL keeps each artifact's
SHA-256, size and handle; the handle is the object key or the relative file path, so a
move between backends keeps every handle unchanged.

## Backend settings

| Setting                           | Meaning                                                                                       |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| `AGENTDB_ARTIFACT_STORE`          | `filesystem` or `s3`. When unset, installs that set `AGENTDB_OBJECT_STORE_ENDPOINT` use `s3`. |
| `AGENTDB_ARTIFACT_ROOT`           | Absolute path of an existing directory writable by the service user (filesystem only).        |
| `AGENTDB_OBJECT_STORE_ENDPOINT`   | S3 endpoint URL (s3 only).                                                                    |
| `AGENTDB_OBJECT_STORE_BUCKET`     | Bucket name (s3 only).                                                                        |
| `AGENTDB_OBJECT_STORE_REGION`     | Region, default `us-east-1` (s3 only).                                                        |
| `AGENTDB_OBJECT_STORE_ACCESS_KEY` | Access key (s3 only, secret).                                                                 |
| `AGENTDB_OBJECT_STORE_SECRET_KEY` | Secret key (s3 only, secret).                                                                 |

`AGENTDB_OBJECT_STORE_PATH_STYLE=true` selects path-style addressing for S3-compatible
servers that need it. The API and coordinator refuse to start when the configured root is
missing, not a directory or not writable, and `/ready` reports the artifact store.

## Move

1. Stop the API and the coordinator so no artifact is written during the copy.
2. Copy. S3 settings come from the `AGENTDB_OBJECT_STORE_*` variables; they are never
   printed.

   ```text
   # S3 to filesystem
   node scripts/artifact-migrate.mjs --from s3 --to filesystem --root /var/lib/agentdb/artifacts
   # filesystem to S3
   node scripts/artifact-migrate.mjs --from filesystem --to s3 --root /var/lib/agentdb/artifacts
   ```

   Every artifact is read, checked against its size and SHA-256 (and the digest recorded
   in S3 metadata when present), written atomically and verified again at the target.
   The source is never modified.

3. Check the result. The tool prints one JSON line with `total`, `copied`, `skipped`,
   `failed`, `conflicts` and `bytes`, and exits 1 when anything failed or conflicted.
   Compare both sides without copying:

   ```text
   node scripts/artifact-migrate.mjs --from s3 --to filesystem --root /var/lib/agentdb/artifacts --verify-only
   ```

4. Set `AGENTDB_ARTIFACT_STORE` (and `AGENTDB_ARTIFACT_ROOT` or the S3 settings) to the
   target, start the services and confirm `/ready` returns 200.

## Resume and conflicts

Run the same command again after an interruption. Artifacts already present at the target
with the same size and SHA-256 are counted as `skipped`; nothing partial is left under a
final name. A target object with different content is reported as a conflict and kept;
`--overwrite-mismatched` replaces it with the verified source. `--prefix t/<tenant>/`
limits a run to one tenant.
