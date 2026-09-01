import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertMigrationContract,
  createPublicationFixture,
  validVersionCommitments,
  type PublicationFixture,
} from './fixtures/publication/schema.fixture.ts';

let fixture: PublicationFixture;

beforeAll(async () => {
  fixture = await createPublicationFixture();
}, 180_000);

afterAll(async () => {
  await fixture?.close();
}, 180_000);

async function expectRejected(sql: string, values: unknown[] = []) {
  await expect(fixture.query(sql, values)).rejects.toBeTruthy();
}

async function insertGraph(suffix = randomUUID()) {
  const publisher = await fixture.query(
    `INSERT INTO core.publishers
      (publisher_key, status, owner_kind, signing_policy, accepted_signing_keys,
       publication_authority, source_revision, provenance_event_id)
     VALUES ($1, 'active', 'platform', '{}', '{"key":"1"}', '{}', 'rev-1', $2)
     RETURNING id`,
    [`publisher.${suffix}`, randomUUID()],
  );
  const definition = await fixture.query(
    `INSERT INTO core.agent_definitions
      (publisher_id, stable_key, display_name, runtime_family, manifest_contract,
       source_revision, provenance_event_id)
     VALUES ($1, $2, 'Fixture agent', 'node', 'agentdb/v1', 'rev-1', $3)
     RETURNING id`,
    [publisher.rows[0]?.id, `agent.${suffix}`, randomUUID()],
  );
  return { publisherId: publisher.rows[0]?.id, definitionId: definition.rows[0]?.id };
}

async function insertCompleteDraft(definitionId: unknown, semanticVersion = '1.0.0') {
  const c = validVersionCommitments;
  return fixture.query(
    `INSERT INTO core.agent_versions
      (agent_definition_id, semantic_version, code_digest, package_digest, image_digest,
       manifest_digest, dependency_digest, manifest, runtime_contract, sdk_compatibility,
       model_requirements, tool_requirements, capability_requirements, configuration_schema,
       signing_key_id, signing_key_version, signature, checksum)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
    [
      definitionId,
      semanticVersion,
      c.code_digest,
      c.package_digest,
      c.image_digest,
      c.manifest_digest,
      c.dependency_digest,
      c.manifest,
      c.runtime_contract,
      c.sdk_compatibility,
      c.model_requirements,
      c.tool_requirements,
      c.capability_requirements,
      c.configuration_schema,
      c.signing_key_id,
      c.signing_key_version,
      c.signature,
      c.checksum,
    ],
  );
}

describe('B-DB-023 publication schema', () => {
  it('has the complete owned catalog, constraints, guards, indexes, RLS, and grants', async () => {
    assertMigrationContract(fixture.migrationSql);
    const tables = await fixture.admin.query(`
      SELECT c.relname, pg_get_userbyid(c.relowner) owner, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='core' AND c.relname IN ('publishers','agent_definitions','agent_versions')
      ORDER BY c.relname`);
    expect(tables.rows).toHaveLength(3);
    expect(
      tables.rows.every(
        (r) => r.owner === 'agentdb_owner' && r.relrowsecurity && r.relforcerowsecurity,
      ),
    ).toBe(true);

    const columns = await fixture.admin
      .query(`SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema='core' AND table_name IN ('publishers','agent_definitions','agent_versions')`);
    const names = new Set(columns.rows.map((r) => `${r.table_name}.${r.column_name}`));
    for (const name of [
      'publishers.id',
      'publishers.publisher_key',
      'publishers.status',
      'publishers.owner_kind',
      'publishers.organization_id',
      'publishers.tenant_id',
      'publishers.signing_policy',
      'publishers.accepted_signing_keys',
      'publishers.publication_authority',
      'publishers.source_revision',
      'publishers.tombstoned_at',
      'publishers.provenance_event_id',
      'publishers.created_at',
      'publishers.updated_at',
      'agent_definitions.id',
      'agent_definitions.publisher_id',
      'agent_definitions.stable_key',
      'agent_definitions.display_name',
      'agent_definitions.description',
      'agent_definitions.source_repository',
      'agent_definitions.source_import_ref',
      'agent_definitions.runtime_family',
      'agent_definitions.manifest_contract',
      'agent_definitions.status',
      'agent_definitions.source_revision',
      'agent_definitions.tombstoned_at',
      'agent_definitions.provenance_event_id',
      'agent_definitions.created_at',
      'agent_definitions.updated_at',
      'agent_versions.id',
      'agent_versions.agent_definition_id',
      'agent_versions.semantic_version',
      'agent_versions.lifecycle',
      'agent_versions.code_digest',
      'agent_versions.package_digest',
      'agent_versions.image_digest',
      'agent_versions.manifest_digest',
      'agent_versions.dependency_digest',
      'agent_versions.manifest',
      'agent_versions.runtime_contract',
      'agent_versions.sdk_compatibility',
      'agent_versions.model_requirements',
      'agent_versions.tool_requirements',
      'agent_versions.capability_requirements',
      'agent_versions.configuration_schema',
      'agent_versions.signing_key_id',
      'agent_versions.signing_key_version',
      'agent_versions.signature',
      'agent_versions.checksum',
      'agent_versions.publication_event_id',
      'agent_versions.published_at',
      'agent_versions.created_at',
      'agent_versions.updated_at',
    ])
      expect(names.has(name), name).toBe(true);
    expect([...names].some((n) => /tenant_agent|private_key|provider|crypto_library/.test(n))).toBe(
      false,
    );

    const constraints = await fixture.admin.query(`SELECT conname, contype FROM pg_constraint
      WHERE connamespace='core'::regnamespace ORDER BY conname`);
    const constraintNames = constraints.rows.map((r) => r.conname);
    expect(constraintNames).toEqual(
      expect.arrayContaining([
        'publishers_publisher_key_unique',
        'publishers_owner_exclusive_check',
        'agent_definitions_identity_unique',
        'agent_versions_identity_unique',
        'agent_versions_published_shape_check',
      ]),
    );
    const foreignKeys = await fixture.admin.query(`
      SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE connamespace='core'::regnamespace AND contype='f'
      ORDER BY conname`);
    expect(foreignKeys.rows.map((r) => r.conname)).toEqual(
      expect.arrayContaining([
        'agent_definitions_publisher_id_fkey',
        'agent_versions_agent_definition_id_fkey',
      ]),
    );
    expect(foreignKeys.rows.some((r) => /REFERENCES core\.publishers/.test(r.def))).toBe(true);
    expect(foreignKeys.rows.some((r) => /REFERENCES core\.agent_definitions/.test(r.def))).toBe(
      true,
    );

    const checks = await fixture.admin.query(`
      SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid='core.publishers'::regclass AND contype='c'`);
    expect(checks.rows.find((r) => r.conname === 'publishers_owner_exclusive_check')?.def).toMatch(
      /organization_id IS NOT NULL/,
    );

    const policies = await fixture.admin.query(`
      SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
      FROM pg_policies WHERE schemaname='core' ORDER BY tablename`);
    expect(policies.rows).toHaveLength(3);
    expect(
      policies.rows.every((r) => r.cmd === 'ALL' && r.qual === 'true' && r.with_check === 'true'),
    ).toBe(true);

    const functions = await fixture.admin.query(`
      SELECT p.proname, pg_get_functiondef(p.oid) AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='core' AND p.proname LIKE 'guard_%'`);
    expect(functions.rows.map((r) => r.proname)).toEqual(
      expect.arrayContaining([
        'guard_publisher_identity',
        'guard_definition_identity',
        'guard_published_version',
      ]),
    );
    expect(functions.rows.find((r) => r.proname === 'guard_publisher_identity')?.def).toMatch(
      /publisher_key is immutable/,
    );
    expect(functions.rows.find((r) => r.proname === 'guard_definition_identity')?.def).toMatch(
      /agent definition identity is immutable/,
    );

    const triggers = await fixture.admin.query(`SELECT tgname FROM pg_trigger
      WHERE tgrelid IN ('core.publishers'::regclass,'core.agent_definitions'::regclass,'core.agent_versions'::regclass)
      AND NOT tgisinternal`);
    expect(triggers.rows.map((r) => r.tgname)).toEqual(
      expect.arrayContaining([
        'publishers_identity_immutable',
        'agent_definitions_identity_immutable',
        'agent_versions_published_immutable',
      ]),
    );
    const indexes = await fixture.admin.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='core'`,
    );
    expect(indexes.rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining([
        'publishers_owner_organization_idx',
        'publishers_owner_tenant_idx',
        'agent_definitions_publisher_idx',
        'agent_versions_definition_lifecycle_idx',
        'agent_versions_publication_event_idx',
      ]),
    );

    const api = await fixture.admin.query(
      `SELECT rolbypassrls FROM pg_roles WHERE rolname='agentdb_api'`,
    );
    expect(api.rows[0]?.rolbypassrls).toBe(false);
    for (const table of ['publishers', 'agent_definitions', 'agent_versions']) {
      const privileges = await fixture.admin.query(
        `SELECT
        has_table_privilege('agentdb_api', $1, 'SELECT') AS select,
        has_table_privilege('agentdb_api', $1, 'INSERT,UPDATE,DELETE') AS dml`,
        [`core.${table}`],
      );
      expect(privileges.rows[0]).toEqual({ select: true, dml: false });
    }
  });

  it('creates and publishes a complete graph through the least-privilege role', async () => {
    const graph = await insertGraph();
    const version = await insertCompleteDraft(graph.definitionId);
    await fixture.query(
      `UPDATE core.agent_versions SET lifecycle='published',
      publication_event_id=$2, published_at=now() WHERE id=$1`,
      [version.rows[0]?.id, randomUUID()],
    );
    const row = await fixture.query('SELECT lifecycle FROM core.agent_versions WHERE id=$1', [
      version.rows[0]?.id,
    ]);
    expect(row.rows[0]?.lifecycle).toBe('published');
  });

  it('rejects duplicate identities, invalid owners, and incomplete publication', async () => {
    const graph = await insertGraph();
    await expectRejected(
      `INSERT INTO core.publishers
      (publisher_key,owner_kind,signing_policy,accepted_signing_keys,publication_authority,source_revision,provenance_event_id)
      VALUES ((SELECT publisher_key FROM core.publishers WHERE id=$1),'platform','{}','{}','{}','x',$2)`,
      [graph.publisherId, randomUUID()],
    );
    await expectRejected(
      `INSERT INTO core.publishers
      (publisher_key,owner_kind,tenant_id,signing_policy,accepted_signing_keys,publication_authority,source_revision,provenance_event_id)
      VALUES ($1,'platform',$2,'{}','{}','{}','x',$3)`,
      [randomUUID(), randomUUID(), randomUUID()],
    );
    await expectRejected(
      `INSERT INTO core.agent_definitions
      (publisher_id,stable_key,display_name,runtime_family,manifest_contract,source_revision,provenance_event_id)
      SELECT publisher_id,stable_key,'duplicate','node','v1','x',$2
      FROM core.agent_definitions WHERE id=$1`,
      [graph.definitionId, randomUUID()],
    );
    const draft = await fixture.query(
      `INSERT INTO core.agent_versions (agent_definition_id,semantic_version)
      VALUES ($1,'incomplete') RETURNING id`,
      [graph.definitionId],
    );
    await expectRejected(
      `INSERT INTO core.agent_versions (agent_definition_id,semantic_version)
       VALUES ($1,'incomplete')`,
      [graph.definitionId],
    );
    await expectRejected(`UPDATE core.agent_versions SET lifecycle='published' WHERE id=$1`, [
      draft.rows[0]?.id,
    ]);
  });

  it('rejects changes to publisher_key, publisher_id, and stable_key', async () => {
    const graph = await insertGraph();
    await expectRejected(`UPDATE core.publishers SET publisher_key=$2 WHERE id=$1`, [
      graph.publisherId,
      `changed.${randomUUID()}`,
    ]);
    const other = await insertGraph();
    await expectRejected(`UPDATE core.agent_definitions SET publisher_id=$2 WHERE id=$1`, [
      graph.definitionId,
      other.publisherId,
    ]);
    await expectRejected(`UPDATE core.agent_definitions SET stable_key=$2 WHERE id=$1`, [
      graph.definitionId,
      `changed.${randomUUID()}`,
    ]);
  });

  it('makes published commitments immutable and permits only forward lifecycle changes', async () => {
    const graph = await insertGraph();
    const version = await insertCompleteDraft(graph.definitionId);
    await fixture.query(
      `UPDATE core.agent_versions SET lifecycle='published', publication_event_id=$2,
      published_at=now() WHERE id=$1`,
      [version.rows[0]?.id, randomUUID()],
    );
    for (const assignment of [
      "semantic_version='2.0.0'",
      "code_digest='changed'",
      "manifest='{}'",
      "signature='changed'",
      "checksum='changed'",
      `publication_event_id='${randomUUID()}'`,
    ]) {
      await expectRejected(`UPDATE core.agent_versions SET ${assignment} WHERE id=$1`, [
        version.rows[0]?.id,
      ]);
    }
    await expectRejected('DELETE FROM core.agent_versions WHERE id=$1', [version.rows[0]?.id]);
    await fixture.query(`UPDATE core.agent_versions SET lifecycle='deprecated' WHERE id=$1`, [
      version.rows[0]?.id,
    ]);
    await expectRejected(`UPDATE core.agent_versions SET lifecycle='published' WHERE id=$1`, [
      version.rows[0]?.id,
    ]);
    await fixture.query(`UPDATE core.agent_versions SET lifecycle='retired' WHERE id=$1`, [
      version.rows[0]?.id,
    ]);
  });

  it('serializes concurrent duplicate semantic versions through the unique constraint', async () => {
    const graph = await insertGraph();
    const [a, b] = await fixture.concurrentClients();
    try {
      const results = await Promise.allSettled([
        a.query(
          `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ($1,'concurrent')`,
          [graph.definitionId],
        ),
        b.query(
          `INSERT INTO core.agent_versions (agent_definition_id,semantic_version) VALUES ($1,'concurrent')`,
          [graph.definitionId],
        ),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const count = await fixture.query(
        `SELECT count(*)::int count FROM core.agent_versions
        WHERE agent_definition_id=$1 AND semantic_version='concurrent'`,
        [graph.definitionId],
      );
      expect(count.rows[0]?.count).toBe(1);
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  });

  it('detects mutations to every security-critical migration commitment', () => {
    for (const token of [
      'publishers_publisher_key_unique',
      'publishers_owner_exclusive_check',
      'agent_definitions_identity_unique',
      'agent_versions_identity_unique',
      'agent_versions_published_immutable',
      'REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC',
    ]) {
      expect(() => assertMigrationContract(fixture.migrationSql.replace(token, ''))).toThrow();
    }
    expect(() =>
      assertMigrationContract(
        `${fixture.migrationSql}\nGRANT INSERT ON core.publishers TO agentdb_api;`,
      ),
    ).toThrow();
  });

  it('proves uniqueness and immutability fail after those guards are dropped', async () => {
    const graph = await insertGraph();
    const key = (
      await fixture.admin.query(`SELECT publisher_key FROM core.publishers WHERE id=$1`, [
        graph.publisherId,
      ])
    ).rows[0]?.publisher_key;
    await fixture.admin.query('SET ROLE agentdb_owner');
    await fixture.admin.query(
      'ALTER TABLE core.publishers DROP CONSTRAINT publishers_publisher_key_unique',
    );
    await fixture.admin.query('RESET ROLE');
    await fixture.query(
      `INSERT INTO core.publishers
        (publisher_key, status, owner_kind, signing_policy, accepted_signing_keys,
         publication_authority, source_revision, provenance_event_id)
       VALUES ($1, 'active', 'platform', '{}', '{"key":"1"}', '{}', 'rev-1', $2)`,
      [key, randomUUID()],
    );
    const duplicates = await fixture.query(
      `SELECT count(*)::int count FROM core.publishers WHERE publisher_key=$1`,
      [key],
    );
    expect(duplicates.rows[0]?.count).toBe(2);

    await fixture.admin.query('SET ROLE agentdb_owner');
    await fixture.admin.query('DROP TRIGGER publishers_identity_immutable ON core.publishers');
    await fixture.admin.query('RESET ROLE');
    await fixture.query(`UPDATE core.publishers SET publisher_key=$2 WHERE id=$1`, [
      graph.publisherId,
      `mutated.${randomUUID()}`,
    ]);
    const changed = await fixture.query(`SELECT publisher_key FROM core.publishers WHERE id=$1`, [
      graph.publisherId,
    ]);
    expect(changed.rows[0]?.publisher_key).not.toBe(key);
  });

  it('grants the fixture role only the privileges the focused probes need', async () => {
    for (const table of ['publishers', 'agent_definitions']) {
      const privileges = await fixture.admin.query(
        `SELECT
          has_table_privilege($1, $2, 'SELECT') AS select,
          has_table_privilege($1, $2, 'INSERT') AS insert,
          has_table_privilege($1, $2, 'UPDATE') AS update,
          has_table_privilege($1, $2, 'DELETE') AS delete`,
        ['agentdb_publication_test', `core.${table}`],
      );
      expect(privileges.rows[0]).toEqual({
        select: true,
        insert: true,
        update: true,
        delete: false,
      });
    }
    const versions = await fixture.admin.query(
      `SELECT
        has_table_privilege('agentdb_publication_test', 'core.agent_versions', 'SELECT') AS select,
        has_table_privilege('agentdb_publication_test', 'core.agent_versions', 'INSERT') AS insert,
        has_table_privilege('agentdb_publication_test', 'core.agent_versions', 'UPDATE') AS update,
        has_table_privilege('agentdb_publication_test', 'core.agent_versions', 'DELETE') AS delete`,
    );
    expect(versions.rows[0]).toEqual({
      select: true,
      insert: true,
      update: true,
      delete: true,
    });
  });
});
