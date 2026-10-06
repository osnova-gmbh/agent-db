import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { posixRelative, sourceFiles } from './architecture-lib.mjs';

const DML = /\b(?:insert\s+into|update|delete\s+from)\s+(?:"?core"?\.)"?([a-z_][a-z0-9_]*)"?/gi;
const VENDOR = /\b(?:pg-boss|pgboss\.|PgBoss|JobWithMetadata|WorkHandler|SendOptions)\b/;

export async function validateSourceBoundaries(root, roots = ['packages', 'services']) {
  const diagnostics = [];
  for (const file of await sourceFiles(root, roots)) {
    const rel = posixRelative(root, file);
    const text = await readFile(file, 'utf8');
    DML.lastIndex = 0;
    if (![...text.matchAll(DML)].length && !VENDOR.test(text)) continue;
    DML.lastIndex = 0;
    for (const match of text.matchAll(DML)) {
      const approved =
        rel.startsWith('migrations/core/') ||
        rel.startsWith('packages/database/src/commands/') ||
        rel.startsWith('packages/db-core/src/migration/') ||
        /^packages\/deployment\/src\/modules\/(initialize|install|registry)\.ts$/.test(rel);
      if (!approved) diagnostics.push(`source/protected-table-dml ${rel}: core.${match[1]}`);
    }
    const publicContract =
      /^(packages\/(contracts|application)\/src\/|packages\/queue-pgboss\/src\/index\.ts)/.test(
        rel,
      );
    if (publicContract && VENDOR.test(text))
      diagnostics.push(`source/vendor-queue-leakage ${rel}: pg-boss public type`);
  }
  return diagnostics;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(
    process.cwd(),
    process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : '.',
  );
  const roots = process.argv.includes('--fixture') ? ['.'] : undefined;
  const diagnostics = await validateSourceBoundaries(root, roots);
  if (diagnostics.length) {
    diagnostics.forEach((message) => console.error(message));
    process.exitCode = 1;
  } else console.log('source boundaries ok: protected DML locations and public queue contracts');
}
