# Context search on a separate instance

`agentdb-postgres:17`, built from `infra/postgres/Dockerfile`, includes pgvector
0.8.0 runtime files. Availability in the image does not install the extension in
a database. `docs/release-manifest.json` and its generated runtime counterpart
pin optional extension `vector` to `0.8.0` under `derived/context-search`.
The default baseline does not enable it. Published images should be selected by
[release digest](release-images.md), not by a mutable local tag.

For an agent such as `cogit.website-support-chat`, provision a separate AgentDB
instance with its own settings file, stack identity, ports, database and volumes.
Do not point the new instance at another instance's database or reuse its volumes.
Complete the normal standalone credentials and identity configuration first.
In that instance's settings, set:

```dotenv
AGENTDB_EXTENSION_PROFILES=derived/context-search
```

For a configured standalone instance, use its own settings file for every command:

```sh
node scripts/agentdb.mjs start --settings ./context-search.env
node scripts/agentdb.mjs verify --settings ./context-search.env
```

`start` runs the deployment migrator before the services become ready. For an
already running instance, explicitly rerun migration after adding the profile:

```sh
node scripts/agentdb.mjs compose --settings ./context-search.env -- run --rm migrator migrate
node scripts/agentdb.mjs verify --settings ./context-search.env
```

Run the normal deployment migration with this setting before verification or
module installation. The deployment authority executes:

```sql
CREATE EXTENSION IF NOT EXISTS "vector" SCHEMA public VERSION '0.8.0';
```

The standalone launcher passes the profile to the migrator and verifier through
`infra/compose/standalone.yaml`. Keep the setting for subsequent migrations and
verification. Before migration, verification reports `missing-enabled-profile`;
with an incorrect installed version it reports `version-mismatch`. Removing the
setting while vector remains installed reports `disabled-profile`; it does not
uninstall vector or remove application data. Diagnose the catalog before making
changes:

```sql
SELECT name, default_version, installed_version
FROM pg_available_extensions WHERE name = 'vector';
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
```

An approved module can then use `public.vector(3)` (choose dimensions appropriate
for its embeddings), HNSW indexes with `public.vector_cosine_ops`, and cosine
distance `OPERATOR(public.<=>)` in its governed tenant schema. The agent module
consumes the extension; it does not install it. Follow the normal module approval,
provisioner grant and forced RLS requirements. Do not put extension DDL in module
migrations: `CREATE`, `ALTER` and `DROP EXTENSION` are blocked, including during
approved maintenance, and the tenant execution role cannot bypass that restriction
with dynamic SQL.

The profile enables only `vector`, not `compliance`/`pgaudit`. `pg_cron` remains
explicitly prohibited; unmanifested extensions such as `file_fdw` and
`plpython3u` remain rejected. Do not grant runtime superuser authority or relax the
manifest to make a module pass. Profile selection on this instance does not enable
vector on other instances.

Existing live coverage in `tests/workspace/compose-foundation.postgres.test.ts`
checks fresh-image availability, default-off behavior, deployment activation,
verification, tenant extension denial and module HNSW search under forced RLS.
`tests/workspace/extension-manifest.static.test.ts` checks the image pins and
manifest policy, including independent instance configurations and prohibited
extensions with context-search enabled.
