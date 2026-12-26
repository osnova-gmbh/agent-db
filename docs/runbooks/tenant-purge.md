# Delete one tenant (tenant purge)

A tenant purge removes every row of one tenant from the shared database, its
queue jobs and its artifact bodies, and leaves a `deleted` tombstone with a
signed deletion receipt in the platform audit stream.

## Module dependencies during deletion

From migration `20261223001000`, a dependent object such as a view in another
schema blocks automatic purge with SQLSTATE `2BP01`. PostgreSQL rolls back
that purge call, including any module functions already dropped in the call.
Have the dependent object's owner review and remove or redirect the dependency
before retrying. Unsupported objects left in the module schema also block
completion. Do not retry with `CASCADE`.

## Clean up module schemas from earlier deletions

Migration `20261223000800` drops the module schema when a tenant enters
`deleting` or `deleted`. It does not revisit existing tombstones. After upgrading,
use a fresh `psql -X -U agentdb_migrator` session against the intended database
to inventory leftovers. The tenant registry remains authoritative even if all
module installation records have gone.

```sql
BEGIN READ ONLY;
SET LOCAL ROLE agentdb_owner;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL agentdb.scope = 'platform';
SELECT t.tenant_id, n.nspname, n.nspowner::regrole AS owner
FROM core.tenants t JOIN pg_namespace n
  ON n.nspname = 'tenant_t_' || replace(t.tenant_id::text, '-', '')
WHERE t.lifecycle = 'deleted'
ORDER BY t.tenant_id;
ROLLBACK;
```

If there are no rows, stop. For each result, verify the deletion record and
inspect the schema and its objects. Pause module DDL during cleanup. For one
reviewed UUID at a time, save the following block as `cleanup.sql` and run
`psql -X -U agentdb_migrator -v tenant_id="$REVIEWED_UUID" -f cleanup.sql`.
This permanently removes the module functions, tables and data. The tombstone
stays in place.

```sql
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE agentdb_owner;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '10s';
SELECT set_config('agentdb.tenant_id', :'tenant_id'::uuid::text, true);
DO $cleanup$
DECLARE
  id uuid := current_setting('agentdb.tenant_id')::uuid;
  target text := core.tenant_schema_name(id);
  ns oid;
  objects text;
BEGIN
  PERFORM FROM core.tenants WHERE tenant_id = id AND lifecycle = 'deleted' FOR UPDATE;
  IF NOT FOUND OR target IS DISTINCT FROM 'tenant_t_' || replace(id::text, '-', '') THEN
    RAISE EXCEPTION 'expected a deleted tenant and its exact module schema';
  END IF;
  SELECT oid INTO STRICT ns FROM pg_namespace
    WHERE nspname = target AND nspowner = 'agentdb_owner'::regrole;

  SELECT string_agg(oid::regprocedure::text, ', ') INTO objects
    FROM pg_proc WHERE pronamespace = ns AND prokind = 'f';
  IF objects IS NOT NULL THEN EXECUTE 'DROP FUNCTION ' || objects || ' RESTRICT'; END IF;
  SELECT string_agg(format('%I.%I', target, relname), ', ') INTO objects
    FROM pg_class WHERE relnamespace = ns AND relkind = 'r' AND NOT relispartition;
  IF objects IS NOT NULL THEN
    -- Extended statistics are automatic dependencies even under RESTRICT.
    EXECUTE 'LOCK TABLE ' || objects || ' IN ACCESS EXCLUSIVE MODE';
    IF EXISTS (SELECT FROM pg_statistic_ext s JOIN pg_class c ON c.oid = s.stxrelid
               WHERE c.relnamespace = ns AND s.stxnamespace <> ns) THEN
      RAISE EXCEPTION 'external statistics depend on tenant tables' USING ERRCODE = '2BP01';
    END IF;
    EXECUTE 'DROP TABLE ' || objects || ' RESTRICT';
  END IF;
  EXECUTE format('DROP SCHEMA %I RESTRICT', target);
END $cleanup$;
COMMIT;
```

Repeat the inventory to confirm the UUID is gone. If ownership, dependencies
or unsupported objects block cleanup, the transaction rolls back. Investigate
the objects before retrying. Do not substitute `CASCADE` or change the tenant
lifecycle to retrigger deletion.

## Steps

1. Suspend the tenant: `POST /v1/admin/tenants/{tenantId}/suspend` with the
   current `expectedVersion`.
2. Request the purge: `POST /v1/admin/tenants/{tenantId}/purge` with the
   suspended version as `expectedVersion`. The request is refused for a tenant
   that is not `suspended`. It moves the tenant to `deleting`; from then on no
   request context can be opened for the tenant.
3. The coordinator purges every tenant in `deleting`, in four phases, each
   step in its own transaction:
   - `queue`: deletes the tenant's pg-boss jobs by id, through pg-boss's public
     API. Job ids come from AgentDB's own tables (`core.queue_dispatches`,
     `core.work_attempts`, `core.action_attempts`, `core.action_queue_jobs`,
     `core.timers`, `core.mailbox_attachment_jobs`, `core.message_outbound`).
   - `rows`: first drops the tenant's own domain schema
     `tenant_t_<tenant id without dashes>` (module tables such as the invoice
     module's, which reference the tenant's core rows), after counting the
     rows of each of its tables (`row_counts` keys `<schema>.<table>`). The
     drop is refused (`conflict`) if any object outside that schema depends on
     an object inside it. Then it deletes the tenant's rows in foreign-key order, in bounded
     batches, under the transaction-local setting `agentdb.tenant_purge`.
     Immutability and append-only triggers accept a delete only from the
     database owner, only for the tenant named by that setting, and only while
     that tenant is `deleting`. The setting has no effect on any other tenant.
   - `objects`: deletes every artifact body under `t/<tenantId>/`
     (`deleteTenantPrefix`, filesystem and S3 backends).
   - `finishing`: signs the deletion receipt (ML-DSA-65, the same signer
     format as message receipts), stores it, sets the tenant to `deleted` and
     appends `tenant.deleted` with the receipt to the platform audit stream.
4. Read the result: `GET /v1/admin/tenants/{tenantId}/purge` returns the phase,
   the per-table row counts, the job count, the object count and, once done,
   the signed receipt.

Rows with `tenant_id IS NULL` (platform rows) are never deleted. The tenant row
itself stays as the `deleted` tombstone. Its slug and display name are replaced.
The tenant ID, external revision (`external_revision`), version and timestamps remain.

## Crashes and resume

Every step commits on its own and is idempotent. If the coordinator stops in the
middle, the next run continues with the phase recorded in `core.tenant_purges`.
Row counts commit with each delete. The coordinator saves the initial job and
file counts before deleting either kind of data. It reuses each inventory on
retry, including after a lost response. Keep writes to the suspended tenant
disabled. Phase telemetry and the signed receipt use the same persistent totals.

Migration 351 adds any counts already committed by an older coordinator to
the remaining inventory once. It cannot reconstruct deletions an older
coordinator never recorded. The current runner no longer calls
`core.tenant_purge_record_jobs` or `core.tenant_purge_record_objects`.
Keep both functions for upgrades until older coordinators are retired.
Remove them in a later forward migration. Do not mix coordinator versions
while a purge is running.

PostgreSQL drops the tenant tables together with `RESTRICT`. Dependencies
through row types and arrays, or leftover schema objects such as views, block
the drop. Resolve the dependency before retrying.

A coordinator that is killed (process death, `SIGKILL`, lost node) cannot
release its maintenance claim on the tenant (`core.maintenance_claims`, job kind
`tenant.purge`). Until that claim's lease runs out, 15 minutes after it was
taken, every other or restarted coordinator skips the tenant, so two
coordinators never purge one tenant at once. After the lease ends the next run
takes the tenant over and finishes it. Do not shorten the lease by hand while
the old coordinator might still be running. The end-to-end test
`tests/workspace/tenant-purge.postgres.test.ts` kills a real coordinator process
midway through the `rows` phase and checks both: the restart skips the tenant
while the lease is live and finishes the purge after it ends.

## Receipt signing key

Without a configured signing key the coordinator completes the `queue`, `rows`
and `objects` phases and then stops in `finishing`; the tenant stays `deleting`
until a key is configured. See the coordinator settings in the README for the
key id and key file variables.

The key file must not be readable by group or others (`chmod 600`); on POSIX
systems the coordinator refuses to start otherwise. The coordinator verifies
every receipt against the key's public half before it stores it. The database
checks only the receipt's shape and that its fields match the recorded counts;
it does not verify the ML-DSA-65 signature, so verify receipts with the public
key when you hand them out.

## Backups are the deletion deadline

Backups are whole-installation copies (`docs/runbooks/backup-restore-freeze.md`).
A purge does not reach into existing backups: a purged tenant's rows and
artifact bodies remain in every backup taken before the purge until that backup
expires. The backup retention period is therefore the deletion deadline that
the operator can promise. Set it to the deadline you commit to, delete expired
backups on schedule, and do not restore a backup that predates a purge into
service without purging the tenant again.
