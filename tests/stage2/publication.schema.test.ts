import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createPublicationFixture,
  type PublicationFixture,
} from './fixtures/publication/schema.fixture.ts';

let fixture: PublicationFixture;
const ids = {
  publisher: '10000000-0000-4000-8000-000000000001',
  definition: '20000000-0000-4000-8000-000000000001',
  version: '30000000-0000-4000-8000-000000000001',
};
const commitments = `code_digest='code', package_digest='package', image_digest='image',
 manifest_digest='manifest', dependency_digest='dependencies', runtime_compatibility='{}',
 sdk_compatibility='{}', model_commitments='{}', tool_commitments='{}',
 capability_commitments='{}', configuration_schema='{}', signer_key_id='key',
 signer_key_version='1', signature='signature', checksum='checksum',
 publication_event_id='40000000-0000-4000-8000-000000000001', published_at=now()`;

async function rejected(sql: string) {
  await expect(fixture.query(sql)).rejects.toThrow();
}

describe('Stage 2 publication identity schema', () => {
  beforeAll(async () => {
    fixture = await createPublicationFixture();
  }, 180_000);
  afterAll(async () => fixture?.cleanup(), 60_000);

  it('owns and exposes exactly the governed shape with RLS and guards', async () => {
    const catalog =
      await fixture.admin(`SELECT c.relname, pg_get_userbyid(c.relowner), c.relrowsecurity,
      (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal) triggers
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='core' AND c.relname IN ('publishers','agent_definitions','agent_versions') ORDER BY 1;`);
    expect(catalog).toMatch(/agent_definitions\s+\| agentdb_owner\s+\| t\s+\|\s+1/);
    expect(catalog).toMatch(/agent_versions\s+\| agentdb_owner\s+\| t\s+\|\s+1/);
    expect(catalog).toMatch(/publishers\s+\| agentdb_owner\s+\| t\s+\|\s+1/);
    const forbidden =
      await fixture.admin(`SELECT count(*) FROM information_schema.columns WHERE table_schema='core'
      AND table_name='agent_definitions' AND column_name IN ('agent_id','authority');`);
    expect(forbidden).toMatch(/\b0\b/);
    const api = await fixture.admin(`SELECT rolbypassrls,
      has_table_privilege('agentdb_api','core.publishers','INSERT,UPDATE,DELETE'),
      pg_has_role('agentdb_api','agentdb_owner','MEMBER') FROM pg_roles WHERE rolname='agentdb_api';`);
    expect(api).toMatch(/f\s+\| f\s+\| f/);
  });

  it('enforces owner shape and stable identities', async () => {
    await fixture.query(`INSERT INTO core.publishers(id,publisher_key,owner_kind,accepted_signing_key_id,accepted_signing_key_version)
      VALUES ('${ids.publisher}','acme','platform','key','1');`);
    await fixture.query(`INSERT INTO core.agent_definitions(id,publisher_id,stable_key,display_name,runtime_metadata,manifest_metadata)
      VALUES ('${ids.definition}','${ids.publisher}','assistant','Assistant','{}','{}');`);
    await rejected(`INSERT INTO core.publishers(publisher_key,owner_kind,organization_id,accepted_signing_key_id,accepted_signing_key_version)
      VALUES ('bad','platform',gen_random_uuid(),'key','1');`);
    await rejected(
      `UPDATE core.publishers SET publisher_key='changed' WHERE id='${ids.publisher}';`,
    );
    await rejected(
      `UPDATE core.agent_definitions SET stable_key='changed' WHERE id='${ids.definition}';`,
    );
    await rejected(`INSERT INTO core.agent_definitions(publisher_id,stable_key,display_name,runtime_metadata,manifest_metadata)
      VALUES ('${ids.publisher}','assistant','Duplicate','{}','{}');`);
  });

  it('requires complete publication and preserves published commitments', async () => {
    await fixture.query(`INSERT INTO core.agent_versions(id,agent_definition_id,semantic_version)
      VALUES ('${ids.version}','${ids.definition}','1.0.0');`);
    await rejected(`UPDATE core.agent_versions SET status='published' WHERE id='${ids.version}';`);
    await fixture.query(
      `UPDATE core.agent_versions SET ${commitments}, status='published' WHERE id='${ids.version}';`,
    );
    await rejected(`UPDATE core.agent_versions SET checksum='changed' WHERE id='${ids.version}';`);
    await rejected(
      `UPDATE core.agent_versions SET semantic_version='2.0.0' WHERE id='${ids.version}';`,
    );
    await rejected(`DELETE FROM core.agent_versions WHERE id='${ids.version}';`);
    await fixture.query(
      `UPDATE core.agent_versions SET status='deprecated' WHERE id='${ids.version}';`,
    );
    await fixture.query(
      `UPDATE core.agent_versions SET status='retired' WHERE id='${ids.version}';`,
    );
  });

  it('serializes duplicate version insertion through the unique identity', async () => {
    const results =
      await fixture.concurrent(`INSERT INTO core.agent_versions(agent_definition_id,semantic_version)
      VALUES ('${ids.definition}','race');`);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const count = await fixture.query(
      `SELECT count(*) FROM core.agent_versions WHERE agent_definition_id='${ids.definition}' AND semantic_version='race';`,
    );
    expect(count).toMatch(/\b1\b/);
  });
});
