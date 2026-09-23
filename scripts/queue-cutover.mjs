import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createQueueCutover } from '../packages/database/dist/index.js';
import { createPgBossAdapters } from '../packages/queue-pgboss/dist/index.js';
import { redactMigrationText } from '../packages/db-core/dist/migration/index.js';

function connection(value) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search) {
    throw new Error('AGENTDB_CUTOVER_URL must be a PostgreSQL URL without query options');
  }
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  };
}

export async function main(argv = process.argv.slice(2)) {
  const mode = argv[0];
  if (!['inventory', 'step', 'apply', 'enable'].includes(mode) || argv.length !== 1) {
    throw new Error('usage: node scripts/queue-cutover.mjs <inventory|step|apply|enable>');
  }
  const url = process.env.AGENTDB_CUTOVER_URL;
  if (!url) throw new Error('AGENTDB_CUTOVER_URL is required');
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const adapters = createPgBossAdapters(connection(url));
  const queue = adapters.createTransactionalApiQueue();
  const cutover = createQueueCutover(pool, queue);
  try {
    if (mode === 'inventory') {
      process.stdout.write(`${JSON.stringify(await cutover.inventory())}\n`);
    } else if (mode === 'step') {
      await queue.start();
      process.stdout.write(`${JSON.stringify({ operation: await cutover.step() })}\n`);
    } else if (mode === 'apply') {
      await queue.start();
      const operations = {};
      let finished = false;
      for (let index = 0; index < 1000; index += 1) {
        const operation = await cutover.step();
        if (!operation) {
          finished = true;
          break;
        }
        operations[operation] = (operations[operation] ?? 0) + 1;
      }
      process.stdout.write(`${JSON.stringify({ operations, finished })}\n`);
      if (!finished) process.exitCode = 2;
    } else {
      process.stdout.write(`${JSON.stringify(await cutover.enable())}\n`);
    }
  } finally {
    await adapters.stop();
    await pool.end();
  }
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main().catch((error) => {
    process.stderr.write(
      `${redactMigrationText(error instanceof Error ? error.message : String(error))}\n`,
    );
    process.exitCode = 1;
  });
}
