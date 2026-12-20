#!/usr/bin/env node
// Inventory of the `core.<name>(...)` database objects the TypeScript code calls, checked
// against the functions, tables and views migrations/core defines.
//
//   node scripts/core-function-inventory.mjs          print the missing names and callers
//   node scripts/core-function-inventory.mjs --write  rewrite docs/db/missing-core-functions.md
//
// tests/workspace/core-function-coverage.contract.test.ts fails when the code calls a name
// that no migration defines and docs/db/missing-core-functions.md does not track.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TRACKED_DOC = 'docs/db/missing-core-functions.md';
const SCANNED_ROOTS = ['packages', 'services'];
// `core` is also the name of a pg Pool in packages/platform-runtime (core.query, core.connect).
const NOT_SQL = new Set(['query', 'connect']);
// Function names passed through `core.${fn}(...)` templates are written as string literals.
const DYNAMIC_LITERAL = /'((?:cmd|get|lookup|put|module)_[a-z0-9_]+)'/g;
const CALL = /(?<![\w$])core\.([a-z_][a-z0-9_]*)\s*\(/g;

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

function stripComments(source) {
  return source
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n');
}

/** Names the code calls, each with the repository-relative files that call it. */
export function calledCoreNames(repoRoot) {
  const calls = new Map();
  const add = (name, file) => {
    if (NOT_SQL.has(name)) return;
    if (!calls.has(name)) calls.set(name, new Set());
    calls.get(name).add(relative(repoRoot, file).split('\\').join('/'));
  };
  for (const root of SCANNED_ROOTS) {
    for (const file of walk(join(repoRoot, root), [])) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const match of source.matchAll(CALL)) add(match[1], file);
      if (source.includes('core.${')) {
        for (const match of source.matchAll(DYNAMIC_LITERAL)) add(match[1], file);
      }
    }
  }
  return calls;
}

/** Functions, tables and views migrations/core defines. */
export function definedCoreNames(repoRoot) {
  const dir = join(repoRoot, 'migrations', 'core');
  const names = new Set();
  const definition =
    /create\s+(?:or\s+replace\s+)?(?:function|procedure|(?:unlogged\s+)?table|(?:materialized\s+)?view)\s+(?:if\s+not\s+exists\s+)?core\.([a-z_][a-z0-9_]*)/gi;
  const rename =
    /alter\s+(?:function|table|view)\s+core\.[a-z0-9_]+(?:\([^)]*\))?\s+rename\s+to\s+([a-z_][a-z0-9_]*)/gi;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.sql')) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    for (const match of sql.matchAll(definition)) names.add(match[1].toLowerCase());
    for (const match of sql.matchAll(rename)) names.add(match[1].toLowerCase());
  }
  return names;
}

/** Names listed in the tracked document (first table column, `core.name`). */
export function trackedCoreNames(repoRoot) {
  const doc = readFileSync(join(repoRoot, TRACKED_DOC), 'utf8');
  const names = new Set();
  for (const match of doc.matchAll(/^\|\s*`core\.([a-z_][a-z0-9_]*)`\s*\|/gm)) names.add(match[1]);
  return names;
}

export function inventory(repoRoot) {
  const called = calledCoreNames(repoRoot);
  const defined = definedCoreNames(repoRoot);
  const missing = new Map(
    [...called].filter(([name]) => !defined.has(name)).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { called, defined, missing };
}

function area(files) {
  const first = [...files][0] ?? '';
  const match = /src\/(?:commands\/)?([^/]+?)(?:\.ts|\/)/.exec(first);
  return match ? match[1] : first;
}

function renderDoc(missing) {
  const rows = [...missing].map(
    ([name, files]) =>
      `| \`core.${name}\` | ${[...files]
        .sort()
        .map((f) => `\`${f}\``)
        .join('<br>')} |`,
  );
  const areas = new Map();
  for (const [, files] of missing) areas.set(area(files), (areas.get(area(files)) ?? 0) + 1);
  const summary = [...areas]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => `${name} (${count})`)
    .join(', ');
  return `# Missing \`core\` database functions

The PostgreSQL 17 baseline rewrite (#397) replaced the pre-baseline migration corpus with
clean \`20261218*\` baselines. Command functions the TypeScript code still calls were not
carried over. Every call to such a function fails at runtime with
\`function core.<name> does not exist\` (HTTP 500).

This document is the tracked list of names the code in \`packages/*/src\` and
\`services/*/src\` calls as \`core.<name>(...)\` that no migration in \`migrations/core\`
defines as a function, table or view. Some entries are tables or columns the code still
writes but the baseline no longer has; the caller has to be rewritten, not the object
restored.

- \`tests/workspace/core-function-coverage.contract.test.ts\` fails when the code calls a
  name that is neither defined nor listed here, and when a listed name is now defined
  (remove the row in the same change).
- Regenerate with \`node scripts/core-function-inventory.mjs --write\` after closing a gap.
  Never add a row to make a new call pass: define the function in a new timestamped
  migration instead.

Restored so far: tenant, principal, membership and artifact-upload commands
(\`20261219000000\`, #424); publication, cohort, worker readiness, worker-token
verification, recovery mode and the empty-claim path (\`20261220000000\`, T1444).

Open areas by first calling module: ${summary}.

${missing.size} names are open.

| Name | Calling code |
| --- | --- |
${rows.join('\n')}
`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const { missing } = inventory(repoRoot);
  if (process.argv.includes('--write')) {
    writeFileSync(join(repoRoot, TRACKED_DOC), renderDoc(missing));
    console.log(`${TRACKED_DOC}: ${missing.size} open names`);
  } else {
    for (const [name, files] of missing) console.log(`core.${name}\t${[...files].join(' ')}`);
    console.log(`${missing.size} names called but not defined`);
  }
}
