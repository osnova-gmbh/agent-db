import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export const SCAN_ROOTS = ['tests', 'scripts', '.github/workflows'];
export const SCAN_FILES = ['vitest.config.ts', 'eslint.config.mjs', 'package.json'];
export const REQUIRED_SCRIPTS = [
  'lint',
  'test',
  'format:check',
  'check:roles',
  'check:scope',
  'check:spec-provenance',
  'verify',
  'verify:pristine',
  'check:antisuppression',
];
export const REQUIRED_CI_STEPS = [
  'pnpm clean',
  'pnpm format:check',
  'pnpm lint',
  'pnpm check:spec-provenance',
  'pnpm check:roles',
  'pnpm check:scope',
  'pnpm check:antisuppression',
  'pnpm typecheck',
  'pnpm verify:clean-build',
  'pnpm test:unit',
  'pnpm test:contract',
  'pnpm test:architecture',
  'pnpm test:postgres',
  'pnpm test:object-store',
  'pnpm test:stack',
];
export const REQUIRED_MANIFEST_GATES = [
  'check:roles',
  'check:scope',
  'check:antisuppression',
  'verify:clean-build',
];

const SKIP_DIRS = new Set(['node_modules', 'dist', 'docs', '.factory-tmp', '.factory-spaces']);

export function loadAllowlist(root = repoRoot) {
  const raw = JSON.parse(
    readFileSync(join(root, 'docs', 'db', 'antisuppression-allowlist.json'), 'utf8'),
  );
  if (!Array.isArray(raw.entries)) {
    throw new Error('allowlist.entries must be an array');
  }
  for (const entry of raw.entries) {
    for (const key of ['path', 'rule', 'reviewBy', 'justification']) {
      if (!entry[key] || typeof entry[key] !== 'string') {
        throw new Error(`allowlist entry missing ${key}`);
      }
    }
  }
  return raw;
}

function isAllowed(allowlist, rel, rule) {
  return allowlist.entries.some(
    (entry) => entry.path === rel.replaceAll('\\', '/') && entry.rule === rule,
  );
}

function walkFiles(dir, acc = []) {
  if (!existsSync(dir)) {
    return acc;
  }
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) {
      continue;
    }
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkFiles(full, acc);
    } else if (/\.(ts|mts|cts|mjs|cjs|js|yml|yaml|json)$/.test(name)) {
      acc.push(full);
    }
  }
  return acc;
}

function collectFiles(root) {
  const files = [];
  for (const rel of SCAN_ROOTS) {
    walkFiles(join(root, rel), files);
  }
  for (const rel of SCAN_FILES) {
    const full = join(root, rel);
    if (existsSync(full)) {
      files.push(full);
    }
  }
  return files;
}

function addHit(hits, file, root, rule, message, pos, sourceFile) {
  const loc =
    sourceFile && pos !== undefined ? sourceFile.getLineAndCharacterOfPosition(pos) : { line: 0 };
  hits.push({
    path: relative(root, file).split(sep).join('/'),
    rule,
    message,
    line: loc.line + 1,
  });
}

function calleeName(node) {
  if (ts.isIdentifier(node)) {
    return node.text;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const left = calleeName(node.expression);
    return left ? `${left}.${node.name.text}` : node.name.text;
  }
  return '';
}

function scanSource(file, text, root, hits) {
  if (!/\.(ts|mts|cts|mjs|cjs|js)$/.test(file)) {
    return;
  }
  const kind =
    file.endsWith('.ts') || file.endsWith('.mts') || file.endsWith('.cts')
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      if (/\.(skip|todo|only|skipIf|runIf)$/.test(name) || /^(xit|xtest|xdescribe)$/.test(name)) {
        const rule =
          name.endsWith('.only') || (name.startsWith('x') && name.includes('only'))
            ? 'only'
            : name.endsWith('.todo')
              ? 'todo'
              : 'skip';
        addHit(
          hits,
          file,
          root,
          rule,
          `suppressed test call ${name}`,
          node.getStart(sourceFile),
          sourceFile,
        );
      }
      if (/^(it|test|describe)$/.test(name) && node.arguments.length >= 2) {
        scanTestBody(node.arguments[1], file, root, hits, sourceFile);
      }
      if (name === 'expect' && node.arguments.length === 1) {
        const arg = node.arguments[0];
        const parent = node.parent;
        if (
          ts.isLiteralExpression(arg) &&
          ts.isPropertyAccessExpression(parent) &&
          parent.name.text === 'toBe' &&
          parent.parent &&
          ts.isCallExpression(parent.parent) &&
          parent.parent.arguments[0] &&
          ts.isLiteralExpression(parent.parent.arguments[0]) &&
          arg.getText(sourceFile) === parent.parent.arguments[0].getText(sourceFile)
        ) {
          addHit(
            hits,
            file,
            root,
            'tautology',
            'expect(literal).toBe(same literal)',
            node.getStart(sourceFile),
            sourceFile,
          );
        }
      }
    }
    if (
      ts.isTryStatement(node) &&
      node.catchClause &&
      node.catchClause.block.statements.length === 0
    ) {
      addHit(
        hits,
        file,
        root,
        'swallow',
        'empty catch swallows failure',
        node.catchClause.getStart(sourceFile),
        sourceFile,
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
}

function scanTestBody(fn, file, root, hits, sourceFile) {
  let body;
  if (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) {
    body = ts.isBlock(fn.body) ? fn.body : undefined;
  }
  if (!body || body.statements.length === 0) {
    return;
  }
  const first = body.statements[0];
  if (ts.isReturnStatement(first)) {
    addHit(
      hits,
      file,
      root,
      'early-return',
      'test body returns unconditionally',
      first.getStart(sourceFile),
      sourceFile,
    );
  }
}

export function scanPolicy(root, hits) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const name of REQUIRED_SCRIPTS) {
    if (!pkg.scripts || typeof pkg.scripts[name] !== 'string' || pkg.scripts[name].trim() === '') {
      hits.push({
        path: 'package.json',
        rule: 'policy-script',
        message: `required script missing: ${name}`,
        line: 1,
      });
    }
  }
  const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
  for (const step of REQUIRED_CI_STEPS) {
    if (!ci.includes(step)) {
      hits.push({
        path: '.github/workflows/ci.yml',
        rule: 'policy-ci',
        message: `required CI step missing: ${step}`,
        line: 1,
      });
    }
  }
  const manifest = JSON.parse(readFileSync(join(root, 'scripts', 'gate-manifest.json'), 'utf8'));
  const ids = new Set((manifest.gates || []).map((gate) => gate.id));
  for (const id of REQUIRED_MANIFEST_GATES) {
    if (!ids.has(id)) {
      hits.push({
        path: 'scripts/gate-manifest.json',
        rule: 'policy-gate',
        message: `required manifest gate missing: ${id}`,
        line: 1,
      });
    }
  }
  const eslint = readFileSync(join(root, 'eslint.config.mjs'), 'utf8');
  if (/ignores:[\s\S]*['"]tests\//.test(eslint)) {
    hits.push({
      path: 'eslint.config.mjs',
      rule: 'policy-ignore',
      message: 'eslint ignores must not hide the tests tree',
      line: 1,
    });
  }
}

export function scanAntisuppression(options = {}) {
  const root = options.root ?? repoRoot;
  const allowlist = options.allowlist ?? loadAllowlist(root);
  const hits = [];
  for (const file of collectFiles(root)) {
    const rel = relative(root, file).split(sep).join('/');
    if (rel.startsWith('docs/')) {
      continue;
    }
    const text = readFileSync(file, 'utf8');
    scanSource(file, text, root, hits);
  }
  if (!options.skipPolicy) {
    scanPolicy(root, hits);
  }
  return hits.filter((hit) => !isAllowed(allowlist, hit.path, hit.rule));
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const hits = scanAntisuppression();
  if (hits.length > 0) {
    for (const hit of hits) {
      process.stderr.write(`${hit.path}:${hit.line} [${hit.rule}] ${hit.message}\n`);
    }
    process.exit(1);
  }
  console.log(
    'antisuppression ok: no skip/todo/only, swallows, tautologies, or policy regressions',
  );
}
