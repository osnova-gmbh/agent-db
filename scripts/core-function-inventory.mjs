// Core function inventory.
//
// Definitions come from migrations/core (in timestamp order, DROP removes). Calls come
// from the TypeScript sources of every package and service (`packages/*/src`,
// `services/*/src`). A call that resolves to no definition is `missing`; a defined
// function that no TypeScript caller and no other migration references is `unused`.
//
//   node scripts/core-function-inventory.mjs           print the inventory (golden file)
//   node scripts/core-function-inventory.mjs --scan    misses per caller file, unused,
//                                                      and functions defined more than once;
//                                                      exits 1 when any is found
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const MIGRATIONS = 'migrations/core';
const SOURCE_PARENTS = ['packages', 'services'];
const PG_CLIENT_METHODS = new Set(['connect', 'query', 'release', 'end', 'on']);

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

function migrationFiles() {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

/** name -> number of CREATE statements, after DROPs, plus the stripped SQL per file. */
function definitions() {
  const defined = new Set();
  const creates = new Map();
  const bodies = [];
  for (const file of migrationFiles()) {
    const sql = stripSqlComments(readFileSync(join(MIGRATIONS, file), 'utf8'));
    bodies.push(sql);
    for (const match of sql.matchAll(
      /\b(create(?:\s+or\s+replace)?|drop)\s+function\s+(?:if\s+exists\s+)?core\.(\w+)\s*\(/gi,
    )) {
      const name = match[2].toLowerCase();
      if (match[1].toLowerCase() === 'drop') {
        defined.delete(name);
        creates.delete(name);
      } else {
        defined.add(name);
        creates.set(name, (creates.get(name) ?? 0) + 1);
      }
    }
  }
  return { defined, creates, bodies };
}

/** Every `.ts` file under packages/<pkg>/src and services/<svc>/src. */
function sourceFiles() {
  const files = [];
  for (const parent of SOURCE_PARENTS) {
    if (!existsSync(parent)) continue;
    for (const unit of readdirSync(parent).sort()) {
      const src = join(parent, unit, 'src');
      if (!existsSync(src) || !statSync(src).isDirectory()) continue;
      for (const path of readdirSync(src, { recursive: true }).sort()) {
        if (!path.endsWith('.ts') || path.endsWith('.d.ts')) continue;
        if (/(?:^|[/\\])(?:dist|node_modules)[/\\]/.test(path)) continue;
        files.push(join(src, path).replaceAll('\\', '/'));
      }
    }
  }
  return files;
}

/** name -> Set of caller files. */
function calls() {
  const callers = new Map();
  const add = (name, file) => {
    const key = name.toLowerCase();
    if (!callers.has(key)) callers.set(key, new Set());
    callers.get(key).add(file);
  };
  for (const file of sourceFiles()) {
    // Comment lines (`//`, `/* ... */`, `/** ... */` and block continuation `*` lines)
    // name tables and functions in prose; only code counts as a call.
    const src = readFileSync(file, 'utf8')
      .replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, '')
      .replace(/\binsert\s+into\s+core\.\w+/gi, '')
      .replace(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?core\.\w+/gi, '');
    for (const [, name] of src.matchAll(/(?<![.\w$])core\.(\w+)\s*\(/gi)) {
      // A JavaScript binding named `core` (a pg pool or client) is not SQL.
      if (!PG_CLIENT_METHODS.has(name)) add(name, file);
    }
    // Dispatch tables and conditional selectors use literal SQL function names.
    if (/\bcore\.\$\{[^}]*\}\s*\(/.test(src)) {
      const names = [
        ...src.matchAll(
          /['"]((?:cmd_|get_|lookup_|put_module_|module_(?:resource_)?dispatch)\w*)['"]/g,
        ),
      ];
      if (!names.length) throw new Error('Unresolved core function selector in ' + file);
      for (const [, name] of names) add(name, file);
    }
  }
  return callers;
}

/** Defined functions that no TypeScript caller and no other SQL statement references. */
function productReferences() {
  const files = [...sourceFiles()];
  for (const name of readdirSync('scripts', { recursive: true }).sort())
    if (/\.(?:mjs|js|ts)$/.test(name)) files.push(join('scripts', name));
  return files
    .filter((file) => !file.endsWith('core-function-inventory.mjs'))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

function unusedFunctions(defined, bodies, callers) {
  const sql = bodies.join('\n');
  const product = productReferences();
  const unused = [];
  for (const name of [...defined].sort()) {
    if (callers.has(name)) continue;
    // Scripts, non-call references and the module platform contract's quoted names.
    if (new RegExp(`\\bcore\\.${name}\\b|['"]${name}['"]`).test(product)) continue;
    const refs = sql
      // Its own definition, ownership, grant and comment statements are no use.
      .replace(
        new RegExp(
          `\\b(?:(?:create(?:\\s+or\\s+replace)?|drop|alter)\\s+function(?:\\s+if\\s+exists)?|on\\s+function)\\s+core\\.${name}\\b`,
          'gi',
        ),
        '',
      )
      .match(new RegExp(`\\bcore\\.${name}\\b`, 'gi'));
    if (!refs) unused.push(name);
  }
  return unused;
}

export function scan() {
  const { defined, creates, bodies } = definitions();
  const callers = calls();
  const missing = new Map();
  for (const [name, files] of callers) {
    if (defined.has(name)) continue;
    for (const file of files) {
      if (!missing.has(file)) missing.set(file, []);
      missing.get(file).push(name);
    }
  }
  const duplicates = [...creates].filter(([, n]) => n > 1).map(([name, n]) => ({ name, n }));
  return {
    migrations: migrationFiles().length,
    defined: defined.size,
    called: callers.size,
    missing: [...missing].sort(([a], [b]) => a.localeCompare(b)),
    missingNames: [...callers.keys()].filter((name) => !defined.has(name)).sort(),
    unused: unusedFunctions(defined, bodies, callers),
    duplicates: duplicates.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function inventory() {
  const { defined } = definitions();
  const callers = calls();
  return (
    [...callers.keys()]
      .sort()
      .map((name) => (defined.has(name) ? 'defined' : 'missing') + ' core.' + name)
      .join('\n') + '\n'
  );
}

function report() {
  const r = scan();
  const out = [];
  out.push(
    `core.* scan: ${r.migrations} migration files, ${r.defined} functions defined, ` +
      `${r.called} called from TypeScript`,
  );
  out.push(`missing: ${r.missingNames.length} functions in ${r.missing.length} caller files`);
  for (const [file, names] of r.missing) out.push(`  ${file}: ${names.sort().join(', ')}`);
  out.push(`unused: ${r.unused.length}`);
  for (const name of r.unused) out.push(`  core.${name}`);
  out.push(`defined more than once: ${r.duplicates.length}`);
  for (const { name, n } of r.duplicates) out.push(`  core.${name} x${n}`);
  process.stdout.write(out.join('\n') + '\n');
  return r.missingNames.length + r.unused.length + r.duplicates.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--scan')) process.exitCode = report();
  else process.stdout.write(inventory());
}
