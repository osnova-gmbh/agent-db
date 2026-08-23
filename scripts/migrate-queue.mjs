import { fileURLToPath } from 'node:url';
import { composePaths, composeQuery } from './compose.mjs';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../packages/queue-boundary/dist/install.js';
import { redactSecrets } from '../packages/db-core/dist/roles/index.js';

function migratorConfig() {
  return {
    host: process.env.AGENTDB_PG_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_HOST_PORT || 55432),
    user: 'agentdb_queue_migrator',
    password:
      process.env.AGENTDB_PASSWORD_agentdb_queue_migrator || process.env.AGENTDB_ROLE_CANARY,
    database: process.env.POSTGRES_DB || 'agentdb',
  };
}

async function main() {
  const paths = composePaths();
  for (const sql of queueInstallPreludeStatements()) {
    await composeQuery(sql, { paths });
  }
  const result = await installQueueSchema(migratorConfig());
  for (const sql of queueOwnershipAndGrantStatements()) {
    await composeQuery(sql, { paths });
  }
  process.stdout.write(`queue schema ${result.schemaVersion}\n`);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main().catch((err) => {
    process.stderr.write(`${redactSecrets(err instanceof Error ? err.message : String(err))}\n`);
    process.exit(1);
  });
}
