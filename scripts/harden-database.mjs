import { fileURLToPath } from 'node:url';
import { composePaths, composeQuery } from './compose.mjs';
import { databaseHardenStatements } from '../packages/db-core/dist/bootstrap/index.js';
import { redactSecrets } from '../packages/db-core/dist/roles/index.js';

async function main() {
  const paths = composePaths();
  for (const sql of databaseHardenStatements()) {
    await composeQuery(sql, { paths });
  }
  process.stdout.write('database hardened\n');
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
