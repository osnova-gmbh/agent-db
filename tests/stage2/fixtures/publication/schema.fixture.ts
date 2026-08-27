import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Pool, PoolClient } from 'pg';

const migrationPath = fileURLToPath(
  new URL('../../../../packages/db-core/migrations/phase-b/023_publication.sql', import.meta.url),
);

export const PUBLICATION_FIXTURE_ROLE = 'agentdb_publication_fixture';

export type PublicationIds = {
  eventId: string;
  publisherId: string;
  definitionId: string;
  versionId: string;
};

export async function installPublicationSchema(
  pool: Pool,
  adminQuery: (sql: string) => Promise<unknown>,
): Promise<void> {
  await adminQuery(`
    DO $role$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${PUBLICATION_FIXTURE_ROLE}') THEN
        CREATE ROLE ${PUBLICATION_FIXTURE_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
          NOREPLICATION NOBYPASSRLS;
      END IF;
    END $role$;
    GRANT ${PUBLICATION_FIXTURE_ROLE} TO agentdb_migrator;
  `);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    // These are Stage 1 dependencies, represented minimally in this isolated leaf fixture.
    await client.query(`
      CREATE TABLE IF NOT EXISTS core.tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      CREATE TABLE IF NOT EXISTS core.organizations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      CREATE TABLE IF NOT EXISTS core.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
    `);
    await client.query(await readFile(migrationPath, 'utf8'));
    await client.query(`
      GRANT USAGE ON SCHEMA core TO ${PUBLICATION_FIXTURE_ROLE};
      GRANT SELECT, INSERT, UPDATE, DELETE
        ON core.publishers, core.agent_definitions, core.agent_versions
        TO ${PUBLICATION_FIXTURE_ROLE};
    `);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function asPublicationRole<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${PUBLICATION_FIXTURE_ROLE}`);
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

export async function createValidPublicationRows(
  client: PoolClient,
  eventId: string,
): Promise<PublicationIds> {
  const publisher = await client.query<{ id: string }>(
    `INSERT INTO core.publishers
       (publisher_key, status, owner_kind, source_revision, provenance_event_id)
     VALUES ('fixture.publisher', 'active', 'platform', 'fixture-r1', $1)
     RETURNING id`,
    [eventId],
  );
  const publisherId = publisher.rows[0]?.id;
  if (!publisherId) throw new Error('failed to create fixture publisher');
  const definition = await client.query<{ id: string }>(
    `INSERT INTO core.agent_definitions
       (publisher_id, stable_key, display_name, required_runtime_family,
        manifest_contract_version, source_revision, provenance_event_id)
     VALUES ($1, 'fixture-agent', 'Fixture agent', 'node', '1', 'fixture-r1', $2)
     RETURNING id`,
    [publisherId, eventId],
  );
  const definitionId = definition.rows[0]?.id;
  if (!definitionId) throw new Error('failed to create fixture definition');
  const version = await client.query<{ id: string }>(
    `INSERT INTO core.agent_versions
       (agent_definition_id, semantic_version, code_digest, package_digest, image_digest,
        manifest_digest, dependency_digest, runtime_contract_version,
        sdk_compatibility_version, signer_key_id, signer_key_version, signature, checksum)
     VALUES ($1, '1.0.0', 'code', 'package', 'image', 'manifest', 'dependencies',
             'runtime-1', 'sdk-1', 'key-1', '1', decode('01', 'hex'), 'checksum')
     RETURNING id`,
    [definitionId],
  );
  const versionId = version.rows[0]?.id;
  if (!versionId) throw new Error('failed to create fixture version');
  return { eventId, publisherId, definitionId, versionId };
}
