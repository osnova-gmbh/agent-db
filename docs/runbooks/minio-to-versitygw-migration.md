# Migrate a standalone object store from MinIO to versitygw

Applies to installs started from `infra/compose/standalone.yaml` before the
object store became the versitygw `object-store` service (for example `hndb`
stacks and the messaging pilot). New installs need nothing from this page.

This runbook was rehearsed only with disposable local containers. It has not
been run against any real server. Migrating a production or pilot server needs
the owner's approval and a downtime window.

## What changes

|                | Before                                   | After                                                                                |
| -------------- | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| Service        | `minio`, port 9000                       | `object-store`, port 7070                                                            |
| Server         | MinIO (AGPL-3.0)                         | versitygw v1.12.0 (Apache-2.0), POSIX backend                                        |
| Volume layout  | MinIO `xl.meta` format                   | `buckets/<bucket>/<key>` files plus `meta/` sidecar metadata                         |
| Default volume | `hndb_object_data`                       | `hndb_versitygw_data`                                                                |
| Credentials    | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | the existing `AGENTDB_OBJECT_STORE_ACCESS_KEY` and `AGENTDB_OBJECT_STORE_SECRET_KEY` |

MinIO stores objects in its own format, so the old volume cannot be mounted
into versitygw. The objects are copied over the S3 API with
[rclone](https://github.com/rclone/rclone) (MIT), which preserves user metadata
(`agentdb-sha256`, `agentdb-size`, `agentdb-media-type`,
`agentdb-classification`). Do not use MinIO's `mc` client (AGPL-3.0).

The old volume is mounted read-only throughout and is kept, so rollback is the
previous release with the old volume.

## Procedure

Run from the checkout that holds `.env.standalone`. Commands print no secret
values. `C` is the Compose invocation you normally use:

```sh
C="docker compose -p ${COMPOSE_PROJECT_NAME:-hndb} --env-file .env.standalone -f infra/compose/standalone.yaml"
```

1. **Record the old names** while the old release is still checked out:

   ```sh
   OLD_VOLUME=$(grep '^AGENTDB_OBJECT_VOLUME=' .env.standalone | cut -d= -f2); OLD_VOLUME=${OLD_VOLUME:-hndb_object_data}
   OLD_IMAGE=$($C images -q minio)   # the MinIO image already on this host
   echo "$OLD_VOLUME $OLD_IMAGE"
   ```

2. **Back up** PostgreSQL and the object store with
   [backup-restore-freeze.md](backup-restore-freeze.md).

3. **Stop the old stack** (volumes are kept): `$C down`.

4. **Switch to the new release.** Check out the AgentDb revision with
   `infra/versitygw/`. In `.env.standalone`:
   - set `AGENTDB_OBJECT_VOLUME` to a new name, for example
     `hndb_versitygw_data`. **Never reuse the old volume name.**
   - set `AGENTDB_OBJECT_STORE_ENDPOINT=http://object-store:7070` if the file
     overrides it;
   - delete the `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD` lines.

5. **Start only the new object store** (creates the new volume):

   ```sh
   $C build object-store
   $C up -d --no-deps --wait object-store
   ```

6. **Start the old MinIO read-only** on a temporary internal network and
   connect the new object store to it:

   ```sh
   docker network create --internal cogit-object-migration
   docker network connect cogit-object-migration "$($C ps -q object-store)"
   umask 077; key=$(grep '^AGENTDB_OBJECT_STORE_ACCESS_KEY=' .env.standalone | cut -d= -f2-)
   secret=$(grep '^AGENTDB_OBJECT_STORE_SECRET_KEY=' .env.standalone | cut -d= -f2-)
   printf 'MINIO_ROOT_USER=%s\nMINIO_ROOT_PASSWORD=%s\n' "$key" "$secret" > migration-source.env
   docker run -d --name object-migration-source --network cogit-object-migration \
     --user 0:0 -v "$OLD_VOLUME:/data:ro" --env-file migration-source.env "$OLD_IMAGE" server /data
   ```

   MinIO logs one `unable to rename ... file access denied` error on the
   read-only volume and keeps serving reads.

7. **Copy and check** with a digest-pinned rclone image (rclone v1.71.2):

   ```sh
   target=$($C ps --format '{{.Name}}' object-store)
   printf '%s\n' RCLONE_CONFIG_SRC_TYPE=s3 RCLONE_CONFIG_SRC_PROVIDER=Minio \
     RCLONE_CONFIG_SRC_ENDPOINT=http://object-migration-source:9000 \
     "RCLONE_CONFIG_SRC_ACCESS_KEY_ID=$key" "RCLONE_CONFIG_SRC_SECRET_ACCESS_KEY=$secret" \
     RCLONE_CONFIG_DST_TYPE=s3 RCLONE_CONFIG_DST_PROVIDER=Other \
     "RCLONE_CONFIG_DST_ENDPOINT=http://$target:7070" \
     "RCLONE_CONFIG_DST_ACCESS_KEY_ID=$key" "RCLONE_CONFIG_DST_SECRET_ACCESS_KEY=$secret" > rclone.env
   unset key secret
   R="docker run --rm --network cogit-object-migration --env-file rclone.env --read-only \
     --cap-drop ALL --security-opt no-new-privileges \
     rclone/rclone@sha256:3103526c506266a9ecdf064efe99bf3677d92ef6407af124d8c56b4f49cbaa51"
   $R copy --metadata --checksum src:agentdb-artifacts dst:agentdb-artifacts --stats-one-line -v
   $R check --one-way src:agentdb-artifacts dst:agentdb-artifacts
   ```

   Continue only if `check` reports `0 differences found` and the matching-file
   count equals the source count (`$R size src:agentdb-artifacts`).

8. **Remove the temporary pieces:**

   ```sh
   docker rm -f object-migration-source
   docker network disconnect cogit-object-migration "$($C ps -q object-store)"
   docker network rm cogit-object-migration
   rm -f rclone.env migration-source.env
   ```

9. **Start everything** with `$C up -d --wait` and check API `/ready`. Read
   back at least one known artifact through the API.

10. **Keep the old volume** until the owner accepts the migration. Removing it
    (`docker volume rm "$OLD_VOLUME"`) is a separate, approved step.

## Rollback

`$C down`, check out the previous AgentDb revision, restore the previous
`.env.standalone` (old volume name and `MINIO_ROOT_*` lines), then `$C up -d`.
The old volume was mounted read-only, so it is unchanged. Artifacts written after
the switch exist only in the new volume.

## Known differences

- rclone adds `mtime` and `btime` user metadata to each copied object.
  AgentDb reads only its own `agentdb-*` keys, so this does not affect
  verification.
- versitygw has no MinIO console, `mc admin` or `/minio/health/*` endpoints.
  Its health endpoint is `GET /health` on port 7070.
- Root credentials are environment-only, so rotation restarts the object store
  (see [key-rotation.md](key-rotation.md)).

## Rehearsal evidence

Local, disposable containers only: a MinIO volume (built from the previous
`infra/minio/Dockerfile` recipe, revision
`7aac2a2c5b7c882e68c1ce017d8256be2feea27f`) was seeded through
`createS3ArtifactStore` with five objects (15 bytes, 5,000,000 bytes, a nested
key, an empty object and a content-addressed `put`). After steps 5–8, rclone
reported `0 differences found` / `5 matching files`, and `verify()` from
`packages/artifact-store/src/s3-store.ts` passed for every object against a new
versitygw container on the migrated volume.
