import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
} from '../../../../scripts/compose.mjs';
import { provisionRoleStatements } from '../../../../packages/db-core/src/roles/index.ts';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const paths = composePaths(root);
const role = 'publication_schema_fixture';

export type PublicationFixture = {
  query(sql: string): Promise<string>;
  admin(sql: string): Promise<string>;
  concurrent(sql: string): Promise<PromiseSettledResult<string>[]>;
  cleanup(): Promise<void>;
};

export async function createPublicationFixture(): Promise<PublicationFixture> {
  const env = {
    ...process.env,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-publication-schema',
    AGENTDB_PG_VOLUME: 'agentdb_publication_schema_pg',
    AGENTDB_PG_NETWORK: 'agentdb_publication_schema_net',
    POSTGRES_HOST_PORT: '55444',
    AGENTDB_ROLE_CANARY: 'publication-fixture-canary',
  };
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  for (const statement of provisionRoleStatements(env))
    await composeQuery(statement, { paths, env });
  await composeQuery(
    `CREATE SCHEMA IF NOT EXISTS core AUTHORIZATION agentdb_owner;
     CREATE TABLE core.organizations (id uuid PRIMARY KEY);
     CREATE TABLE core.tenants (id uuid PRIMARY KEY);
     ALTER TABLE core.organizations OWNER TO agentdb_owner;
     ALTER TABLE core.tenants OWNER TO agentdb_owner;
     CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;`,
    { paths, env },
  );
  const migration = await readFile(
    new URL('../../../../packages/db-core/migrations/phase-b/023_publication.sql', import.meta.url),
    'utf8',
  );
  await composeQuery(`SET ROLE agentdb_owner; ${migration}`, { paths, env });
  await composeQuery(
    `GRANT USAGE ON SCHEMA core TO ${role};
     GRANT SELECT, INSERT, UPDATE, DELETE ON core.publishers, core.agent_definitions, core.agent_versions TO ${role};`,
    { paths, env },
  );
  const admin = async (sql: string) => (await composeQuery(sql, { paths, env })).stdout;
  const query = async (sql: string) => admin(`SET ROLE ${role}; ${sql}`);
  return {
    query,
    admin,
    concurrent: (sql) => Promise.allSettled([query(sql), query(sql)]),
    cleanup: () => composeReset({ paths, env }).then(() => undefined),
  };
}
