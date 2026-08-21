import { fileURLToPath } from 'node:url';
import { composePaths, composeQuery } from './compose.mjs';
import {
  VERIFY_MEMBERSHIP_SQL,
  VERIFY_ROLE_SQL,
  provisionRoleStatements,
  redactSecrets,
} from '../packages/db-core/dist/roles/index.js';

async function main(argv) {
  const command = argv[0];
  const paths = composePaths();
  if (command === 'provision') {
    for (const sql of provisionRoleStatements()) {
      await composeQuery(sql, { paths });
    }
    process.stdout.write('roles provisioned\n');
    return;
  }
  if (command === 'verify') {
    const roles = await composeQuery(VERIFY_ROLE_SQL, { paths });
    const members = await composeQuery(VERIFY_MEMBERSHIP_SQL, { paths });
    process.stdout.write(`${roles.stdout}\n${members.stdout}\n`);
    return;
  }
  throw new Error('usage: node scripts/provision-roles.mjs <provision|verify>');
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`${redactSecrets(err instanceof Error ? err.message : String(err))}\n`);
    process.exit(1);
  });
}
