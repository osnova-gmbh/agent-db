import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXACT_ROLE_NAMES = [
  'agentdb_owner',
  'agentdb_migrator',
  'agentdb_extension_owner',
  'agentdb_queue_owner',
  'agentdb_queue_migrator',
  'agentdb_health',
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
  'agentdb_migration_executor',
];

export const FORBIDDEN_ALIASES = ['agentdb_deploy', 'agentdb_queue'];

const PRODUCT_ROOTS = ['packages', 'services'];
const TEXT_EXT = new Set(['.ts', '.js', '.mjs', '.cjs', '.json', '.sql', '.yml', '.yaml', '.md']);

// Canonical role-contract definition files. These are the source of truth for
// the forbidden aliases (agentdb_deploy, agentdb_queue) and therefore must
// contain those literal strings. Scanning them would produce false positives,
// so they are excluded from the product-tree alias scan.
const ROLE_CONTRACT_FILES = new Set([
  'packages/db-core/src/roles/plan.ts',
  'packages/db-core/src/roles/provision.ts',
]);

function isWordChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

export function findForbiddenAliases(text) {
  const hits = [];
  for (const alias of FORBIDDEN_ALIASES) {
    let from = 0;
    while (from < text.length) {
      const idx = text.indexOf(alias, from);
      if (idx === -1) break;
      const before = text[idx - 1];
      const after = text[idx + alias.length];
      if (!isWordChar(before) && !isWordChar(after)) {
        hits.push({ alias, index: idx });
      }
      from = idx + alias.length;
    }
  }
  return hits;
}

export function parseRoleMatrix(raw) {
  const matrix = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!matrix || !Array.isArray(matrix.roles)) {
    throw new Error('role matrix must contain a roles array');
  }
  const names = matrix.roles.map((role) => role.name);
  return { matrix, names };
}

export function assertExactRoleSet(names) {
  const expected = [...EXACT_ROLE_NAMES].sort();
  const actual = [...names].sort();
  const same = expected.length === actual.length && expected.every((name, i) => name === actual[i]);
  if (!same) {
    throw new Error(
      `role set mismatch: expected [${expected.join(', ')}], got [${actual.join(', ')}]`,
    );
  }
  return true;
}

function shouldScanFile(rel) {
  const posix = rel.split(sep).join('/');
  const ext = posix.includes('.') ? posix.slice(posix.lastIndexOf('.')) : '';
  if (!TEXT_EXT.has(ext)) return false;
  if (posix.startsWith('node_modules/') || posix.includes('/node_modules/')) return false;
  if (posix.startsWith('dist/') || posix.includes('/dist/')) return false;
  if (ROLE_CONTRACT_FILES.has(posix)) return false;
  return true;
}

export async function scanTree(rootDir, options = {}) {
  const roots = options.roots ?? PRODUCT_ROOTS;
  const findings = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist')
          continue;
        await walk(full);
        continue;
      }
      const rel = relative(rootDir, full);
      if (!shouldScanFile(rel)) continue;
      const text = await readFile(full, 'utf8');
      for (const hit of findForbiddenAliases(text)) {
        findings.push({ file: rel.split(sep).join('/'), ...hit });
      }
    }
  }

  for (const root of roots) {
    const target = join(rootDir, root);
    const info = await stat(target).catch(() => null);
    if (!info) continue;
    if (info.isFile()) {
      const rel = relative(rootDir, target);
      if (!shouldScanFile(rel)) continue;
      const text = await readFile(target, 'utf8');
      for (const hit of findForbiddenAliases(text)) {
        findings.push({ file: rel.split(sep).join('/'), ...hit });
      }
    } else {
      await walk(target);
    }
  }
  return findings;
}

export async function loadAndAssertMatrix(matrixPath) {
  const raw = await readFile(matrixPath, 'utf8');
  const { names } = parseRoleMatrix(raw);
  assertExactRoleSet(names);
  return names;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const matrixPath = join(repoRoot, 'docs', 'db', 'role-matrix.json');
  await loadAndAssertMatrix(matrixPath);
  const findings = await scanTree(repoRoot);
  if (findings.length > 0) {
    const lines = findings.map((f) => `${f.file}: forbidden alias ${f.alias}`);
    console.error(lines.join('\n'));
    process.exit(1);
  }
  console.log(`role contract ok: ${EXACT_ROLE_NAMES.length} roles, no product aliases`);
}
