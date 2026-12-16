import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
} from '../../packages/db-core/src/index.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  checksumMigrationSql,
  discoverCoreMigrations,
  ensureLedger,
  parseMigrationFilename,
  runCoreMigrations,
  type DiscoveredMigration,
} from '../../packages/db-core/src/migration/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { createProofContext, closeProofContext } from '../../scripts/pgboss-proof/context.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const legacyDirectory = join(root, 'migrations', 'core-legacy-invoice');
const history = {
  canonical: { count: 200, head: 216, fingerprint: '1779f9c1dd2183780a24f4e2216d1f9b' },
  legacy: { count: 213, head: 229, fingerprint: '2dd2fe719e36fadbbac31a43e8ac7486' },
};

type Lineage = keyof typeof history;
type LedgerEntry = {
  identity: string;
  sequence: number;
  digest: string;
  applied_at: string;
};

function sequences(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function pendingSequences(lineage: Lineage): number[] {
  return [
    ...(lineage === 'canonical'
      ? [
          ...[
            217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 240, 250, 260,
            270, 280, 290, 291, 292, 293, 300, 310, 320, 321, 322, 340, 341, 350, 351,
          ],
          ...sequences(360, 388),
        ]
      : sequences(259, 306)),
    390,
    391,
  ];
}

async function historicalMigrations(lineage: Lineage): Promise<DiscoveredMigration[]> {
  const canonical = discoverCoreMigrations(root);
  if (lineage === 'canonical') return canonical.filter((migration) => migration.sequence <= 216);

  const archivedFiles = (await readdir(legacyDirectory))
    .filter((filename) => /^0002[0-2][0-9]__.*\.sql$/.test(filename))
    .sort();
  const archived = await Promise.all(
    archivedFiles.map(async (filename) => {
      const path = join(legacyDirectory, filename);
      return {
        ...parseMigrationFilename(filename),
        identity: filename.slice(0, -4),
        filename,
        path,
        digest: checksumMigrationSql(await readFile(path)),
      };
    }),
  );
  return [...canonical.filter((migration) => migration.sequence < 200), ...archived];
}

function assertHistoricalPin(migrations: DiscoveredMigration[], lineage: Lineage): void {
  const pin = history[lineage];
  // The historic fingerprints pin every identity, sequence and normalized SQL digest.
  const commitment = migrations.map((m) => `${m.identity}:${m.sequence}:${m.digest}`).join(',');
  expect(migrations).toHaveLength(pin.count);
  expect(migrations.at(-1)?.sequence).toBe(pin.head);
  expect(createHash('md5').update(commitment).digest('hex')).toBe(pin.fingerprint);
}

async function ledger(client: pg.Client): Promise<LedgerEntry[]> {
  const result = await client.query<LedgerEntry>(
    `SELECT identity, sequence, digest, applied_at::text FROM core.schema_migrations ORDER BY sequence`,
  );
  return result.rows;
}

async function seedInvoice(client: pg.Client): Promise<string> {
  const [tenant, principal, grant, artifact, intake, source] = Array.from({ length: 6 }, () =>
    randomUUID(),
  );
  const hash = createHash('sha256').update('synthetic invoice PDF commitment').digest();
  await client.query(
    `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
     VALUES ($1, 'migration-invoice-fixture', 'Migration Invoice Fixture', 'active')`,
    [tenant],
  );
  await client.query(
    `INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES ($1, $2, 'default', 'Fixture Workspace', true, 'active')`,
    [tenant, randomUUID()],
  );
  await client.query(
    `INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
     VALUES ($1, $2, 'tenant-audit', 0, decode(repeat('00',32),'hex'))`,
    [tenant, randomUUID()],
  );
  await client.query(
    `INSERT INTO core.principals (principal_id, kind, display_name, status)
     VALUES ($1, 'service', 'Fixture Mail Scanner', 'active')`,
    [principal],
  );
  await client.query(
    `INSERT INTO core.memberships (tenant_id, membership_id, principal_id, role_name)
     VALUES ($1, $2, $3, 'member')`,
    [tenant, randomUUID(), principal],
  );
  await client.query(
    `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability)
     VALUES ($1, $2, $3, 'discovery.scan')`,
    [tenant, grant, principal],
  );
  await client.query(
    `INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
     VALUES ($1, $2, $3, 853, 'application/pdf', 'internal')`,
    [tenant, artifact, hash],
  );
  await client.query(
    `INSERT INTO core.case_intakes (tenant_id, intake_id, source, external_event_id, artifact_id,
       artifact_sha256, artifact_byte_length, artifact_media_type, artifact_classification, source_type)
     VALUES ($1, $2, 'fixture-mailbox', 'fixture-invoice', $3, $4, 853, 'application/pdf', 'internal', 'gmail.invoice')`,
    [tenant, intake, artifact, hash],
  );
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE agentdb_owner');
    await client.query(`SELECT core.begin_request('tenant',$1,$2,$3,$4,NULL)`, [
      tenant,
      principal,
      randomUUID(),
      randomUUID(),
    ]);
    await client.query(
      `INSERT INTO core.mailbox_queue_sources (tenant_id, source_id, source, namespace, checkpoint_key,
         scanner_principal_id, scan_generation)
       VALUES ($1, $2, 'fixture-mailbox', 'fixture-invoices', 'fixture-checkpoint', $3, 1)`,
      [tenant, source, principal],
    );
    await client.query(
      `INSERT INTO core.discovery_checkpoints (tenant_id, namespace, checkpoint_key, version, state)
       VALUES ($1, 'fixture-invoices', 'fixture-checkpoint', 7, '{"cursor":"synthetic-next-page"}')`,
      [tenant],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  return tenant;
}

async function invoiceSnapshot(client: pg.Client, tenant: string): Promise<unknown> {
  const { rows } = await client.query<{ snapshot: unknown }>(
    `SELECT jsonb_build_object('intake',to_jsonb(i),'originalPdf',to_jsonb(a),'source',to_jsonb(s),
                              'checkpoint',to_jsonb(c),'grant',to_jsonb(g)) AS snapshot
     FROM core.case_intakes i JOIN core.artifacts a ON a.tenant_id=i.tenant_id AND a.artifact_id=i.artifact_id
     JOIN core.mailbox_queue_sources s ON s.tenant_id=i.tenant_id AND s.source=i.source
     JOIN core.discovery_checkpoints c ON c.tenant_id=s.tenant_id AND c.namespace=s.namespace
       AND c.checkpoint_key=s.checkpoint_key
     JOIN core.capability_grants g ON g.tenant_id=i.tenant_id AND g.principal_id=s.scanner_principal_id
     WHERE i.tenant_id=$1`,
    [tenant],
  );
  expect(rows).toHaveLength(1);
  return rows[0]?.snapshot;
}

async function mutationRejected(
  client: pg.Client,
  config: pg.ClientConfig,
  record: LedgerEntry,
): Promise<void> {
  const restore = async (identity: string, digest: string) => {
    await client.query('BEGIN');
    try {
      await client.query(
        'ALTER TABLE core.schema_migrations DISABLE TRIGGER schema_migrations_immutable',
      );
      await client.query(
        'UPDATE core.schema_migrations SET identity=$1, digest=$2 WHERE sequence=$3',
        [identity, digest, record.sequence],
      );
      await client.query(
        'ALTER TABLE core.schema_migrations ENABLE TRIGGER schema_migrations_immutable',
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  };

  for (const [identity, digest] of [
    [record.identity, '0'.repeat(64)],
    [`${String(record.sequence).padStart(6, '0')}__unknown_invoice_history`, record.digest],
  ]) {
    await restore(identity, digest);
    try {
      const before = await ledger(client);
      await expect(runCoreMigrations(root, config, { mode: 'up' })).rejects.toMatchObject({
        code: 'CHECKSUM',
      });
      expect(await ledger(client)).toEqual(before);
    } finally {
      await restore(record.identity, record.digest);
    }
  }
}

async function reviewBoundary(client: pg.Client): Promise<unknown> {
  // The purge inventory fails closed if any tenant table lacks either policy.
  const inventory = await client.query(
    `SELECT count(*)::int AS tables FROM core.tenant_purge_tables() AS t(rel)
     JOIN pg_class c ON c.oid = t.rel
     WHERE c.relname LIKE 'invoice_review_%' OR c.relname = 'local_invoice_review_receipts'`,
  );
  expect(inventory.rows).toEqual([{ tables: 7 }]);
  await client.query('BEGIN');
  try {
    await client.query(
      'CREATE POLICY purge_inventory_probe ON core.artifact_uploads AS RESTRICTIVE FOR SELECT TO agentdb_owner USING (false)',
    );
    await expect(client.query('SELECT * FROM core.tenant_purge_tables()')).rejects.toMatchObject({
      detail: 'restrictive policy on core.artifact_uploads',
    });
  } finally {
    await client.query('ROLLBACK');
  }
  const compatibility = await client.query<{ component: string; version: string }>(
    'SELECT component, version FROM core.component_versions ORDER BY component',
  );
  expect(
    Object.fromEntries(compatibility.rows.map(({ component, version }) => [component, version])),
  ).toEqual(RELEASE_MANIFEST.components);
  const { rows } = await client.query(
    `SELECT c.relrowsecurity AS rls, c.relforcerowsecurity AS forced_rls,
        pg_get_userbyid(c.relowner) AS owner,
        has_table_privilege('agentdb_api',c.oid,'SELECT') AS api_reads_receipts,
        has_table_privilege('agentdb_coordinator',c.oid,'SELECT') AS coordinator_reads_receipts,
        has_function_privilege('agentdb_api','core.get_local_invoice_review(jsonb)','EXECUTE') AS api_get,
        has_function_privilege('agentdb_api','core.cmd_local_invoice_review(jsonb,text,bytea)','EXECUTE') AS api_decide,
        has_function_privilege('agentdb_api','core.query_invoice_reviews(jsonb)','EXECUTE') AS api_query,
        (SELECT count(*)::integer FROM core.local_invoice_review_receipts) AS receipt_count,
        (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull)
          ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns
     FROM pg_class c WHERE c.oid='core.local_invoice_review_receipts'::regclass`,
  );
  expect(rows).toHaveLength(1);
  const boundary = rows[0];
  expect(boundary).toMatchObject({
    rls: true,
    forced_rls: true,
    owner: 'agentdb_owner',
    api_reads_receipts: false,
    coordinator_reads_receipts: false,
    api_get: true,
    api_decide: true,
    api_query: true,
    receipt_count: 0,
  });
  return boundary;
}

async function withDatabase<T>(
  exercise: (client: pg.Client, config: pg.ClientConfig) => Promise<T>,
): Promise<T> {
  const context = await createProofContext();
  const client = new pg.Client({
    ...context.connection('agentdb_local'),
    password: context.env.POSTGRES_PASSWORD,
  });
  try {
    await composeUp({ paths: context.paths, env: context.env });
    await client.connect();
    for (const sql of provisionRoleStatements(context.env)) await client.query(sql);
    for (const sql of databaseHardenStatements()) await client.query(sql);
    await client.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    return await exercise(client, context.connection('agentdb_migrator'));
  } finally {
    try {
      await client.end();
    } finally {
      await closeProofContext(context);
    }
  }
}

async function exerciseUpgrade(lineage: Lineage): Promise<unknown> {
  const historical = await historicalMigrations(lineage);
  assertHistoricalPin(historical, lineage);
  return withDatabase(async (client, config) => {
    const lock = await acquireCoreMigrationLock(config);
    try {
      await ensureLedger(lock.client);
      await applyPending(lock.client, historical);
    } finally {
      await lock.release();
    }
    const tenant = await seedInvoice(client);
    const invoice = await invoiceSnapshot(client, tenant);
    const before = await ledger(client);
    const head = before.at(-1);
    if (!head) throw new Error('Historical migration baseline was not applied');
    await mutationRejected(client, config, head);
    expect(await ledger(client)).toEqual(before);

    const pending = pendingSequences(lineage);
    const status = await runCoreMigrations(root, config, { mode: 'status' });
    expect(status.applied).toEqual([]);
    expect(status.verified.map((row) => row.identity)).toEqual(before.map((row) => row.identity));
    expect(status.pending.map((row) => row.sequence)).toEqual(pending);
    expect(await ledger(client)).toEqual(before);

    const applied = await runCoreMigrations(root, config, { mode: 'up' });
    expect(applied.applied.map((row) => row.sequence)).toEqual(pending);
    expect(applied.pending).toEqual([]);
    const after = await ledger(client);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).map(({ sequence }) => sequence)).toEqual(pending);
    expect(await invoiceSnapshot(client, tenant)).toEqual(invoice);

    const verified = await runCoreMigrations(root, config, { mode: 'verify' });
    expect(verified.pending).toEqual([]);
    expect(verified.verified).toEqual(
      after.map(({ identity, sequence, digest }) => ({ identity, sequence, digest })),
    );
    expect((await runCoreMigrations(root, config)).applied).toEqual([]);
    expect(await ledger(client)).toEqual(after);
    return reviewBoundary(client);
  });
}

it('upgrades both populated invoice lineages without changing applied history or stored invoices', async () => {
  const canonical = await exerciseUpgrade('canonical');
  const legacy = await exerciseUpgrade('legacy');
  expect(legacy).toEqual(canonical);
}, 420_000);

it('uses the canonical invoice lineage for an empty database', async () => {
  await withDatabase(async (client, config) => {
    const fresh = await runCoreMigrations(root, config);
    expect(fresh.applied.map(({ sequence }) => sequence)).toEqual([
      ...(await historicalMigrations('canonical')).map(({ sequence }) => sequence),
      ...pendingSequences('canonical'),
    ]);
    expect(fresh.pending).toEqual([]);
    await reviewBoundary(client);
  });
}, 240_000);
