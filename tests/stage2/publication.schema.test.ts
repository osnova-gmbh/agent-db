import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  PUBLICATION_FIXTURE_ROLE,
  asPublicationRole,
  createValidPublicationRows,
  installPublicationSchema,
  type PublicationIds,
} from './fixtures/publication/schema.fixture.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'publication_fixture_canary';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: password,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-stage2-publication',
  POSTGRES_HOST_PORT: '55447',
  AGENTDB_PG_VOLUME: 'agentdb_stage2_publication_pg',
  AGENTDB_PG_NETWORK: 'agentdb_stage2_publication_net',
};

let pool: Pool;
let ids: PublicationIds;

async function owner<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function expectSqlState(work: Promise<unknown>, state: string): Promise<void> {
  try {
    await work;
    throw new Error(`expected PostgreSQL error ${state}`);
  } catch (error) {
    expect(error).toMatchObject({ code: state });
  }
}

async function protectionCount(client: PoolClient): Promise<number> {
  const result = await client.query<{ count: string }>(`
    SELECT count(*)::text AS count FROM (
      SELECT conname AS name FROM pg_constraint
       WHERE connamespace = 'core'::regnamespace AND conname IN (
         'publishers_publisher_key_key', 'publishers_owner_shape_check',
         'agent_definitions_publisher_stable_key_key',
         'agent_versions_definition_semantic_version_key',
         'agent_versions_published_shape_check'
       )
      UNION ALL
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname IN (
        'publishers_identity_immutable', 'agent_definitions_identity_immutable',
        'agent_versions_published_immutable'
      )
    ) protections
  `);
  return Number(result.rows[0]?.count);
}

beforeAll(async () => {
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
  await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
  pool = new Pool({
    host: '127.0.0.1',
    port: 55447,
    user: 'agentdb_migrator',
    password,
    database: 'agentdb',
    max: 6,
  });
  await runCoreMigrations(repoRoot, {
    host: '127.0.0.1',
    port: 55447,
    user: 'agentdb_migrator',
    password,
    database: 'agentdb',
  });
  await installPublicationSchema(pool, (sql) => composeQuery(sql, { paths, env }));
  const eventId = await owner(async (client) => {
    const result = await client.query<{ id: string }>(
      'INSERT INTO core.events DEFAULT VALUES RETURNING id',
    );
    if (!result.rows[0]) throw new Error('event fixture failed');
    return result.rows[0].id;
  });
  ids = await asPublicationRole(pool, (client) => createValidPublicationRows(client, eventId));
}, 180_000);

afterAll(async () => {
  await pool?.end();
  await composeReset({ paths, env }).catch(() => undefined);
}, 180_000);

describe('B-DB-023 publication schema', () => {
  it('has the exact tables, generated identities, constraints, guards, indexes, RLS, owner and grants', async () => {
    const client = await pool.connect();
    try {
      const tables = await client.query<{
        tablename: string;
        tableowner: string;
        rowsecurity: boolean;
      }>(`
        SELECT tablename, tableowner, rowsecurity FROM pg_tables
        WHERE schemaname = 'core' AND tablename IN ('publishers','agent_definitions','agent_versions')
        ORDER BY tablename
      `);
      expect(tables.rows).toEqual([
        { tablename: 'agent_definitions', tableowner: 'agentdb_owner', rowsecurity: true },
        { tablename: 'agent_versions', tableowner: 'agentdb_owner', rowsecurity: true },
        { tablename: 'publishers', tableowner: 'agentdb_owner', rowsecurity: true },
      ]);
      expect(await protectionCount(client)).toBe(8);

      const defaults = await client.query<{ table_name: string; column_default: string }>(`
        SELECT table_name, column_default FROM information_schema.columns
        WHERE table_schema='core' AND column_name='id'
          AND table_name IN ('publishers','agent_definitions','agent_versions')
      `);
      expect(defaults.rows).toHaveLength(3);
      for (const row of defaults.rows) expect(row.column_default).toContain('gen_random_uuid');

      const columns = await client.query<{ table_name: string; column_name: string }>(`
        SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema='core' AND table_name IN ('publishers','agent_definitions','agent_versions')
        ORDER BY table_name, ordinal_position
      `);
      const byTable = Object.groupBy(columns.rows, (row) => row.table_name);
      expect(byTable.publishers?.map((row) => row.column_name)).toEqual([
        'id',
        'publisher_key',
        'status',
        'owner_kind',
        'organization_id',
        'tenant_id',
        'signing_policy',
        'accepted_signing_keys',
        'publication_authority',
        'source_revision',
        'tombstoned_at',
        'provenance_event_id',
        'created_at',
        'updated_at',
      ]);
      expect(byTable.agent_definitions?.map((row) => row.column_name)).toEqual([
        'id',
        'publisher_id',
        'stable_key',
        'display_name',
        'description',
        'source_repository_ref',
        'source_import_ref',
        'required_runtime_family',
        'manifest_contract_version',
        'status',
        'source_revision',
        'tombstoned_at',
        'provenance_event_id',
        'created_at',
        'updated_at',
      ]);
      expect(byTable.agent_versions?.map((row) => row.column_name)).toEqual([
        'id',
        'agent_definition_id',
        'semantic_version',
        'lifecycle',
        'code_digest',
        'package_digest',
        'image_digest',
        'manifest_digest',
        'dependency_digest',
        'runtime_contract_version',
        'sdk_compatibility_version',
        'model_requirements',
        'tool_requirements',
        'capability_requirements',
        'configuration_schema',
        'signer_key_id',
        'signer_key_version',
        'signature',
        'checksum',
        'publication_event_id',
        'published_at',
        'created_at',
        'updated_at',
      ]);
      expect(columns.rows.map((row) => row.column_name).join(' ')).not.toMatch(
        /agent_id|authority_column|private_key|provider|crypto_library/,
      );

      const foreignKeys = await client.query<{ conname: string }>(`
        SELECT conname FROM pg_constraint WHERE connamespace='core'::regnamespace AND contype='f'
          AND conrelid IN ('core.publishers'::regclass,'core.agent_definitions'::regclass,'core.agent_versions'::regclass)
      `);
      expect(foreignKeys.rows.map((row) => row.conname).sort()).toEqual([
        'agent_definitions_provenance_event_id_fkey',
        'agent_definitions_publisher_id_fkey',
        'agent_versions_agent_definition_id_fkey',
        'agent_versions_publication_event_id_fkey',
        'publishers_organization_id_fkey',
        'publishers_provenance_event_id_fkey',
        'publishers_tenant_id_fkey',
      ]);
      const policies = await client.query(
        `SELECT policyname FROM pg_policies WHERE schemaname='core' AND tablename IN ('publishers','agent_definitions','agent_versions')`,
      );
      expect(policies.rowCount).toBe(3);
      const indexes = await client.query(
        `SELECT indexname FROM pg_indexes WHERE schemaname='core' AND tablename IN ('publishers','agent_definitions','agent_versions')`,
      );
      expect(indexes.rows.map((row: { indexname: string }) => row.indexname)).toEqual(
        expect.arrayContaining([
          'publishers_organization_id_idx',
          'publishers_tenant_id_idx',
          'agent_versions_lifecycle_idx',
          'agent_versions_publication_event_id_idx',
        ]),
      );

      const privilege = await client.query<{
        api_dml: boolean;
        fixture_dml: boolean;
        api_owner_member: boolean;
        api_bypass: boolean;
      }>(`
        SELECT
          (has_table_privilege('agentdb_api','core.publishers','INSERT')
            OR has_table_privilege('agentdb_api','core.publishers','UPDATE')
            OR has_table_privilege('agentdb_api','core.publishers','DELETE')) AS api_dml,
          (has_table_privilege('${PUBLICATION_FIXTURE_ROLE}','core.publishers','INSERT')
            AND has_table_privilege('${PUBLICATION_FIXTURE_ROLE}','core.publishers','UPDATE')
            AND has_table_privilege('${PUBLICATION_FIXTURE_ROLE}','core.publishers','DELETE')) AS fixture_dml,
          pg_has_role('agentdb_api','agentdb_owner','MEMBER') AS api_owner_member,
          (SELECT rolbypassrls FROM pg_roles WHERE rolname='agentdb_api') AS api_bypass
      `);
      expect(privilege.rows[0]).toEqual({
        api_dml: false,
        fixture_dml: true,
        api_owner_member: false,
        api_bypass: false,
      });
    } finally {
      client.release();
    }
  });

  it('publishes and permits only published to deprecated to retired', async () => {
    await asPublicationRole(pool, async (client) => {
      await client.query(
        `UPDATE core.agent_versions SET lifecycle='published', publication_event_id=$2,
        published_at=now(), updated_at=now() WHERE id=$1`,
        [ids.versionId, ids.eventId],
      );
      await client.query(
        `UPDATE core.agent_versions SET lifecycle='deprecated', updated_at=now() WHERE id=$1`,
        [ids.versionId],
      );
      await client.query(
        `UPDATE core.agent_versions SET lifecycle='retired', updated_at=now() WHERE id=$1`,
        [ids.versionId],
      );
      const result = await client.query(`SELECT lifecycle FROM core.agent_versions WHERE id=$1`, [
        ids.versionId,
      ]);
      expect(result.rows[0]?.lifecycle).toBe('retired');
    });
  });

  it('accepts each exact publisher owner shape', async () => {
    const references = await owner(async (client) => {
      const tenant = await client.query<{ id: string }>(
        'INSERT INTO core.tenants DEFAULT VALUES RETURNING id',
      );
      const organization = await client.query<{ id: string }>(
        'INSERT INTO core.organizations DEFAULT VALUES RETURNING id',
      );
      return { tenantId: tenant.rows[0]?.id, organizationId: organization.rows[0]?.id };
    });
    await asPublicationRole(pool, async (client) => {
      await client.query(
        `INSERT INTO core.publishers
          (publisher_key,owner_kind,organization_id,source_revision,provenance_event_id)
         VALUES ('fixture.organization','organization',$1,'r1',$2)`,
        [references.organizationId, ids.eventId],
      );
      await client.query(
        `INSERT INTO core.publishers
          (publisher_key,owner_kind,tenant_id,source_revision,provenance_event_id)
         VALUES ('fixture.tenant','tenant',$1,'r1',$2)`,
        [references.tenantId, ids.eventId],
      );
    });
  });

  it('rejects duplicate identities, invalid owners, incomplete publication and tenant-agent linkage', async () => {
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.publishers (publisher_key,owner_kind,source_revision,provenance_event_id)
       VALUES ('fixture.publisher','platform','r2',$1)`,
          [ids.eventId],
        ),
      ),
      '23505',
    );
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.publishers (publisher_key,owner_kind,tenant_id,source_revision,provenance_event_id)
       VALUES ('bad.owner','platform',gen_random_uuid(),'r1',$1)`,
          [ids.eventId],
        ),
      ),
      '23514',
    );
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.agent_definitions (publisher_id,stable_key,display_name,required_runtime_family,
       manifest_contract_version,source_revision,provenance_event_id) VALUES ($1,'fixture-agent','x','node','1','r',$2)`,
          [ids.publisherId, ids.eventId],
        ),
      ),
      '23505',
    );
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.agent_versions (agent_definition_id,semantic_version,lifecycle)
       VALUES ($1,'bad','published')`,
          [ids.definitionId],
        ),
      ),
      '23514',
    );
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.agent_definitions (publisher_id,stable_key,display_name,required_runtime_family,
       manifest_contract_version,source_revision,provenance_event_id,agent_id)
       VALUES ($1,'tenant-local','x','node','1','r',$2,gen_random_uuid())`,
          [ids.publisherId, ids.eventId],
        ),
      ),
      '42703',
    );
  });

  it('rejects stable identity and every published commitment mutation or deletion', async () => {
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(`UPDATE core.publishers SET publisher_key='changed' WHERE id=$1`, [
          ids.publisherId,
        ]),
      ),
      '23000',
    );
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(`UPDATE core.agent_definitions SET stable_key='changed' WHERE id=$1`, [
          ids.definitionId,
        ]),
      ),
      '23000',
    );
    for (const column of [
      'semantic_version',
      'code_digest',
      'package_digest',
      'image_digest',
      'manifest_digest',
      'dependency_digest',
      'runtime_contract_version',
      'sdk_compatibility_version',
      'signer_key_id',
      'signer_key_version',
      'signature',
      'checksum',
      'publication_event_id',
    ]) {
      const value =
        column === 'signature'
          ? `decode('02','hex')`
          : column === 'publication_event_id'
            ? 'gen_random_uuid()'
            : `'changed'`;
      await expectSqlState(
        asPublicationRole(pool, (client) =>
          client.query(
            `UPDATE core.agent_versions SET ${column}=${value}, lifecycle='retired' WHERE id=$1`,
            [ids.versionId],
          ),
        ),
        '23000',
      );
    }
    await expectSqlState(
      asPublicationRole(pool, (client) =>
        client.query(`DELETE FROM core.agent_versions WHERE id=$1`, [ids.versionId]),
      ),
      '23000',
    );
  });

  it('serializes concurrent duplicate semantic versions through the unique constraint', async () => {
    const insert = () =>
      asPublicationRole(pool, (client) =>
        client.query(
          `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ($1,'2.0.0')`,
          [ids.definitionId],
        ),
      );
    const results = await Promise.allSettled([insert(), insert()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected).toMatchObject({ reason: { code: '23505' } });
  });

  it('detects mutation of every identity, shape, immutability, and production-DML protection', async () => {
    const protections = [
      ['CONSTRAINT', 'publishers_publisher_key_key', 'core.publishers'],
      ['CONSTRAINT', 'publishers_owner_shape_check', 'core.publishers'],
      ['CONSTRAINT', 'agent_definitions_publisher_stable_key_key', 'core.agent_definitions'],
      ['CONSTRAINT', 'agent_versions_definition_semantic_version_key', 'core.agent_versions'],
      ['CONSTRAINT', 'agent_versions_published_shape_check', 'core.agent_versions'],
      ['TRIGGER', 'publishers_identity_immutable', 'core.publishers'],
      ['TRIGGER', 'agent_definitions_identity_immutable', 'core.agent_definitions'],
      ['TRIGGER', 'agent_versions_published_immutable', 'core.agent_versions'],
    ] as const;
    for (const [kind, name, table] of protections) {
      await owner(async (client) => {
        await client.query(`SAVEPOINT mutation`);
        await client.query(
          kind === 'TRIGGER'
            ? `DROP TRIGGER ${name} ON ${table}`
            : `ALTER TABLE ${table} DROP CONSTRAINT ${name}`,
        );
        expect(await protectionCount(client)).toBe(7);
        await client.query(`ROLLBACK TO SAVEPOINT mutation`);
      });
    }
    await owner(async (client) => {
      await client.query('SAVEPOINT grant_mutation');
      await client.query('GRANT INSERT ON core.publishers TO agentdb_api');
      const widened = await client.query<{ allowed: boolean }>(
        `SELECT has_table_privilege('agentdb_api','core.publishers','INSERT') AS allowed`,
      );
      expect(widened.rows[0]?.allowed).toBe(true);
      await client.query('ROLLBACK TO SAVEPOINT grant_mutation');
    });
  });
});
