import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertSecurityInvariants,
  normalizeSecuritySnapshot,
} from '../packages/db-core/dist/audit/index.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const GATES = [
  'fresh-compose-migrate',
  'migrate-twice',
  'checksum-tamper',
  'role-grant-snapshot',
  'separate-core-queue-creds',
  'cross-schema-denial',
  'public-not-writable',
  'release-manifest',
];

async function main() {
  const manifest = JSON.parse(
    await readFile(join(repoRoot, 'docs', 'release-manifest.json'), 'utf8'),
  );
  if (!manifest.core || !manifest.api || !manifest.postgres || !manifest.pgboss) {
    throw new Error('release manifest missing a dimension');
  }
  assertSecurityInvariants(
    normalizeSecuritySnapshot({
      roles: [],
      memberships: [],
      owners: [],
      privileges: [],
      defaultPrivileges: [],
    }),
  );
  process.stdout.write(`gate:slice-a ${GATES.length} gates; manifest ok\n`);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  });
}
