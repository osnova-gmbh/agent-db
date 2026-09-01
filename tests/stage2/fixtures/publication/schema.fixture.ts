import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { composePaths, composeReset, composeUp } from '../../../../scripts/compose.mjs';
import { provisionRoleStatements } from '../../../../packages/db-core/src/roles/index.ts';

const { Client } = pg;
const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'publication_fixture_password';

export const publicationIds = {
  organization: '10000000-0000-4000-8000-000000000001',
  tenant: '10000000-0000-4000-8000-000000000002',
  event: '10000000-0000-4000-8000-000000000003',
};

export const publicationEnv = {
  ...process.env,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-publication-schema',
  POSTGRES_HOST_PORT: '55441',
  AGENTDB_PG_VOLUME: 'agentdb_publication_schema_pg',
  AGENTDB_PG_NETWORK: 'agentdb_publication_schema_net',
  AGENTDB_PASSWORD_agentdb_migrator: password,
};

function client() {
  return new Client({
    host: '127.0.0.1',
    port: 55441,
    user: 'agentdb_local',
    password: 'replace-me-local-only',
    database: 'agentdb',
  });
}

export async function adminSql<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string) {
  const connection = client();
  await connection.connect();
  try {
    return await connection.query<T>(sql);
  } finally {
    await connection.end();
  }
}

export async function fixtureSql<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string) {
  const connection = client();
  await connection.connect();
  try {
    await connection.query('SET ROLE publication_schema_fixture');
    return await connection.query<T>(sql);
  } finally {
    await connection.end();
  }
}

export async function setupPublicationSchema() {
  await composeReset({ paths, env: publicationEnv }).catch(() => undefined);
  await composeUp({ paths, env: publicationEnv });
  for (const statement of provisionRoleStatements(publicationEnv)) await adminSql(statement);

  await adminSql(`
    GRANT CREATE ON DATABASE agentdb TO agentdb_owner;
    SET ROLE agentdb_owner;
    CREATE SCHEMA core AUTHORIZATION agentdb_owner;
    CREATE TABLE core.organizations (id uuid PRIMARY KEY);
    CREATE TABLE core.tenants (id uuid PRIMARY KEY);
    CREATE TABLE core.events (id uuid PRIMARY KEY);
    INSERT INTO core.organizations VALUES ('${publicationIds.organization}');
    INSERT INTO core.tenants VALUES ('${publicationIds.tenant}');
    INSERT INTO core.events VALUES ('${publicationIds.event}');
  `);
  const migration = await readFile(
    new URL('../../../../packages/db-core/migrations/phase-b/023_publication.sql', import.meta.url),
    'utf8',
  );
  await adminSql(`SET ROLE agentdb_owner; ${migration}`);
  await adminSql(`
    CREATE ROLE publication_schema_fixture NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    GRANT USAGE ON SCHEMA core TO publication_schema_fixture;
    GRANT SELECT, INSERT, UPDATE, DELETE ON core.publishers, core.agent_definitions, core.agent_versions TO publication_schema_fixture;
    CREATE POLICY publishers_fixture_dml ON core.publishers TO publication_schema_fixture USING (true) WITH CHECK (true);
    CREATE POLICY agent_definitions_fixture_dml ON core.agent_definitions TO publication_schema_fixture USING (true) WITH CHECK (true);
    CREATE POLICY agent_versions_fixture_dml ON core.agent_versions TO publication_schema_fixture USING (true) WITH CHECK (true);
  `);
}

export async function teardownPublicationSchema() {
  await composeReset({ paths, env: publicationEnv }).catch(() => undefined);
}

export const completeVersionValues = `
  'sha256:code', 'sha256:package', 'sha256:image', 'sha256:manifest', 'sha256:dependencies',
  'runtime/v1', '["sdk/v1"]'::jsonb, '{"contract":"v1"}'::jsonb,
  '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb,
  'publisher-key', '7', decode('0102', 'hex'), decode('0304', 'hex'),
  '${publicationIds.event}', now()
`;
