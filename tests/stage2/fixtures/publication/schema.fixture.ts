import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { composePaths, composeReset, composeUp } from '../../../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
const migrationPath = fileURLToPath(
  new URL('../../../../packages/db-core/migrations/phase-b/023_publication.sql', import.meta.url),
);
const role = 'agentdb_publication_test';

export type PublicationFixture = {
  admin: Client;
  migrationSql: string;
  query: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  concurrentClients: () => Promise<[Client, Client]>;
  close: () => Promise<void>;
};

export const validVersionCommitments = {
  code_digest: 'sha256:code',
  package_digest: 'sha256:package',
  image_digest: 'sha256:image',
  manifest_digest: 'sha256:manifest',
  dependency_digest: 'sha256:dependencies',
  manifest: { contract: 'agentdb/v1' },
  runtime_contract: 'node22',
  sdk_compatibility: '^1.0.0',
  model_requirements: { models: [] },
  tool_requirements: { tools: [] },
  capability_requirements: { capabilities: [] },
  configuration_schema: { type: 'object' },
  signing_key_id: 'publisher-key',
  signing_key_version: '1',
  signature: 'stored-signature-commitment',
  checksum: 'sha256:publication',
};

function connection() {
  return {
    host: '127.0.0.1',
    port: 55441,
    user: 'agentdb_local',
    password: 'replace-me-local-only',
    database: 'agentdb',
  };
}

async function roleClient(): Promise<Client> {
  const client = new Client(connection());
  await client.connect();
  await client.query(`SET ROLE ${role}`);
  return client;
}

export async function createPublicationFixture(): Promise<PublicationFixture> {
  const paths = composePaths(repoRoot);
  const env = {
    ...process.env,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-publication-schema',
    AGENTDB_PG_VOLUME: 'agentdb_publication_schema_pg',
    AGENTDB_PG_NETWORK: 'agentdb_publication_schema_net',
    POSTGRES_HOST_PORT: '55441',
  };
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  const admin = new Client(connection());
  await admin.connect();
  const migrationSql = await readFile(migrationPath, 'utf8');
  await admin.query(`
    CREATE ROLE agentdb_owner NOLOGIN;
    CREATE ROLE agentdb_api NOLOGIN;
    CREATE ROLE agentdb_coordinator NOLOGIN;
    CREATE ROLE ${role} NOLOGIN NOBYPASSRLS;
    GRANT agentdb_owner TO agentdb_local;
    CREATE SCHEMA core AUTHORIZATION agentdb_owner;
    GRANT USAGE ON SCHEMA core TO agentdb_api, agentdb_coordinator, ${role};
    SET ROLE agentdb_owner;
  `);
  await admin.query(migrationSql);
  await admin.query(`
    RESET ROLE;
    GRANT SELECT, INSERT, UPDATE ON core.publishers, core.agent_definitions TO ${role};
    GRANT SELECT, INSERT, UPDATE, DELETE ON core.agent_versions TO ${role};
  `);

  return {
    admin,
    migrationSql,
    async query(text, values = []) {
      const client = await roleClient();
      try {
        return await client.query(text, values);
      } finally {
        await client.end();
      }
    },
    async concurrentClients() {
      return Promise.all([roleClient(), roleClient()]);
    },
    async close() {
      await admin.end();
      await composeReset({ paths, env });
    },
  };
}

export function assertMigrationContract(sql: string): void {
  const required = [
    'publishers_publisher_key_unique',
    'publishers_owner_exclusive_check',
    'agent_definitions_identity_unique',
    'agent_versions_identity_unique',
    'agent_versions_published_immutable',
    'REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC',
  ];
  for (const commitment of required) {
    if (!sql.includes(commitment)) throw new Error(`missing publication contract: ${commitment}`);
  }
  if (
    !sql.includes('GRANT SELECT ON TABLE') ||
    /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*agentdb_api/i.test(sql)
  ) {
    throw new Error('agentdb_api base-table DML denial is missing');
  }
}
