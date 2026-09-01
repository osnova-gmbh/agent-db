import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminSql,
  completeVersionValues,
  fixtureSql,
  publicationIds,
  setupPublicationSchema,
  teardownPublicationSchema,
} from './fixtures/publication/schema.fixture.ts';

let publisherId: string;
let definitionId: string;

async function rejected(sql: string) {
  await expect(fixtureSql(sql)).rejects.toBeTruthy();
}

describe('B-DB-023 publication schema', () => {
  beforeAll(async () => {
    await setupPublicationSchema();
    publisherId = (
      await fixtureSql<{ id: string }>(`
        INSERT INTO core.publishers
          (publisher_key, status, owner_kind, signing_policy, accepted_signing_keys, publication_authority)
        VALUES ('platform.example', 'active', 'platform', '{}', '[]', '{}') RETURNING id;
      `)
    ).rows[0]!.id;
    definitionId = (
      await fixtureSql<{ id: string }>(`
        INSERT INTO core.agent_definitions
          (publisher_id, stable_key, display_name, runtime_family, manifest_contract)
        VALUES ('${publisherId}', 'assistant', 'Assistant', 'nodejs', '{"version":1}') RETURNING id;
      `)
    ).rows[0]!.id;
  }, 180_000);

  afterAll(teardownPublicationSchema, 180_000);

  it('creates exactly the scoped tables with generated UUIDs, owners, RLS, policies and indexes', async () => {
    const tables = await adminSql<{
      tablename: string;
      tableowner: string;
      rowsecurity: boolean;
      forcerowsecurity: boolean;
    }>(`
      SELECT c.relname AS tablename, pg_get_userbyid(c.relowner) AS tableowner,
             c.relrowsecurity AS rowsecurity, c.relforcerowsecurity AS forcerowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='core' AND c.relkind='r' AND c.relname IN ('publishers','agent_definitions','agent_versions')
      ORDER BY c.relname;
    `);
    expect(tables.rows).toHaveLength(3);
    expect(
      tables.rows.every(
        (r) => r.tableowner === 'agentdb_owner' && r.rowsecurity && r.forcerowsecurity,
      ),
    ).toBe(true);

    const defaults = await adminSql<{ count: string }>(`
      SELECT count(*) FROM information_schema.columns
      WHERE table_schema='core' AND table_name IN ('publishers','agent_definitions','agent_versions')
        AND column_name='id' AND column_default LIKE 'gen_random_uuid%';
    `);
    expect(defaults.rows[0]!.count).toBe('3');
    const indexes = await adminSql<{ indexname: string }>(`
      SELECT indexname FROM pg_indexes WHERE schemaname='core'
        AND tablename IN ('publishers','agent_definitions','agent_versions');
    `);
    expect(indexes.rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining([
        'publishers_publisher_key_key',
        'agent_definitions_publisher_stable_key_key',
        'agent_versions_definition_semantic_version_key',
        'publishers_organization_id_idx',
        'publishers_tenant_id_idx',
        'agent_versions_publication_event_id_idx',
      ]),
    );
  });

  it('catalogs every FK/check/unique constraint and immutable trigger', async () => {
    const constraints = await adminSql<{ conname: string }>(`
      SELECT conname FROM pg_constraint WHERE connamespace='core'::regnamespace
        AND conrelid IN ('core.publishers'::regclass,'core.agent_definitions'::regclass,'core.agent_versions'::regclass);
    `);
    expect(constraints.rows.map((r) => r.conname)).toEqual(
      expect.arrayContaining([
        'publishers_publisher_key_key',
        'publishers_status_check',
        'publishers_owner_kind_check',
        'publishers_owner_shape_check',
        'publishers_organization_id_fkey',
        'publishers_tenant_id_fkey',
        'publishers_provenance_event_id_fkey',
        'agent_definitions_publisher_stable_key_key',
        'agent_definitions_publisher_id_fkey',
        'agent_definitions_provenance_event_id_fkey',
        'agent_versions_definition_semantic_version_key',
        'agent_versions_lifecycle_check',
        'agent_versions_published_commitments_check',
        'agent_versions_agent_definition_id_fkey',
        'agent_versions_publication_event_id_fkey',
      ]),
    );
    const triggers = await adminSql<{ tgname: string }>(`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN
        ('core.publishers'::regclass,'core.agent_definitions'::regclass,'core.agent_versions'::regclass);
    `);
    expect(triggers.rows.map((r) => r.tgname)).toEqual(
      expect.arrayContaining([
        'publishers_immutable_identity',
        'agent_definitions_immutable_identity',
        'agent_versions_published_immutable',
      ]),
    );
  });

  it('enforces stable identities, publisher owner shape, and version uniqueness', async () => {
    await rejected(
      `INSERT INTO core.publishers (publisher_key,status,owner_kind,signing_policy,accepted_signing_keys,publication_authority) VALUES ('platform.example','active','platform','{}','[]','{}');`,
    );
    await rejected(
      `INSERT INTO core.publishers (publisher_key,owner_kind,tenant_id,signing_policy,accepted_signing_keys,publication_authority) VALUES ('bad-owner','organization','${publicationIds.tenant}','{}','[]','{}');`,
    );
    await rejected(`UPDATE core.publishers SET publisher_key='changed' WHERE id='${publisherId}';`);
    await rejected(
      `INSERT INTO core.agent_definitions (publisher_id,stable_key,display_name,runtime_family,manifest_contract) VALUES ('${publisherId}','assistant','duplicate','nodejs','{}');`,
    );
    await rejected(
      `UPDATE core.agent_definitions SET stable_key='changed' WHERE id='${definitionId}';`,
    );
    await fixtureSql(
      `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ('${definitionId}','0.1.0');`,
    );
    await rejected(
      `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ('${definitionId}','0.1.0');`,
    );
  });

  it('requires commitments and makes published content immutable while permitting deprecation and retirement', async () => {
    await fixtureSql(`INSERT INTO core.agent_versions
      (agent_definition_id,semantic_version,code_digest,package_digest,image_digest,manifest_digest,dependency_digest,
       runtime_contract_version,sdk_compatibility_versions,manifest,dependency_requirements,model_requirements,
       tool_requirements,capability_requirements,configuration_schema,signer_key_id,signer_key_version,signature,
       checksum,publication_event_id,published_at)
      VALUES ('${definitionId}','1.0.0',${completeVersionValues});`);
    await rejected(
      `UPDATE core.agent_versions SET lifecycle='published' WHERE semantic_version='0.1.0';`,
    );
    await fixtureSql(
      `UPDATE core.agent_versions SET lifecycle='published' WHERE semantic_version='1.0.0';`,
    );
    for (const mutation of [
      `semantic_version='1.0.1'`,
      `code_digest='changed'`,
      `manifest='{}'`,
      `signer_key_version='8'`,
      `signature=decode('ff','hex')`,
      `checksum=decode('ff','hex')`,
      `publication_event_id=NULL`,
    ])
      await rejected(`UPDATE core.agent_versions SET ${mutation} WHERE semantic_version='1.0.0';`);
    await rejected(`DELETE FROM core.agent_versions WHERE semantic_version='1.0.0';`);
    await fixtureSql(
      `UPDATE core.agent_versions SET lifecycle='deprecated' WHERE semantic_version='1.0.0';`,
    );
    await fixtureSql(
      `UPDATE core.agent_versions SET lifecycle='retired' WHERE semantic_version='1.0.0';`,
    );
    await rejected(
      `UPDATE core.agent_versions SET lifecycle='published' WHERE semantic_version='1.0.0';`,
    );
  });

  it('allows exactly one concurrent definition/version identity', async () => {
    const pair = '2.0.0';
    const results = await Promise.allSettled([
      fixtureSql(
        `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ('${definitionId}','${pair}');`,
      ),
      fixtureSql(
        `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ('${definitionId}','${pair}');`,
      ),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const stored = await fixtureSql<{ count: string }>(
      `SELECT count(*) FROM core.agent_versions WHERE agent_definition_id='${definitionId}' AND semantic_version='${pair}';`,
    );
    expect(stored.rows[0]!.count).toBe('1');
  });

  it('keeps production API base-table DML unreachable and excludes forbidden schema shapes', async () => {
    const role = await adminSql<{ rolbypassrls: boolean; owns: string; dml: boolean }>(`
      SELECT r.rolbypassrls,
        count(c.oid) FILTER (WHERE c.relowner=r.oid)::text AS owns,
        bool_or(has_table_privilege(r.oid,c.oid,'INSERT') OR
                has_table_privilege(r.oid,c.oid,'UPDATE') OR
                has_table_privilege(r.oid,c.oid,'DELETE')) AS dml
      FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE r.rolname='agentdb_api' AND n.nspname='core'
        AND c.relname IN ('publishers','agent_definitions','agent_versions') GROUP BY r.rolbypassrls;
    `);
    expect(role.rows[0]).toEqual({ rolbypassrls: false, owns: '0', dml: false });
    const forbidden = await adminSql<{ count: string }>(`
      SELECT count(*) FROM information_schema.columns WHERE table_schema='core'
        AND table_name IN ('publishers','agent_definitions','agent_versions')
        AND (column_name ~ '(tenant_agent|authority_column|private|credential|provider|crypto_library|mutable_payload)'
          OR udt_name ~ '(provider|crypto)');
    `);
    expect(forbidden.rows[0]!.count).toBe('0');
  });
});
