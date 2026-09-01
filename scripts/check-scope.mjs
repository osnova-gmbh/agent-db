import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanTree } from './check-role-contract.mjs';

export const SEMANTIC_QUEUE_METHODS = ['send', 'fetch', 'complete', 'work', 'dispatch', 'attempt'];

export const PRODUCT_ROOTS = ['packages', 'services'];
// Historical prose lives under docs/ and is an explicit non-product exception.

const TEXT_EXT = new Set(['.ts', '.js', '.mjs', '.cjs', '.json', '.sql', '.yml', '.yaml', '.md']);

const SECRET_FILE_NAMES = new Set(['credentials.json', 'id_rsa', 'id_ed25519']);
const SECRET_FILE_EXT = new Set(['.pem', '.p12', '.pfx']);

export const SECRET_LITERALS = [
  { id: 'openai-sk', re: /\bsk-[A-Za-z0-9]{20,}/ },
  { id: 'private-key', re: /BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY/ },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
];

export const FORBIDDEN_SCHEMA_NAMES = ['cogit_saas'];
export const FORBIDDEN_SCHEMA_PREFIX = 'cogit_rt_';

const QUEUE_METHOD_RE = new RegExp(
  String.raw`export\s+(?:async\s+)?(?:function|const|let|var)\s+(${SEMANTIC_QUEUE_METHODS.join('|')})\b|export\s*\{[^}]*\b(${SEMANTIC_QUEUE_METHODS.join('|')})\b`,
);

function isWordChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

function findBareToken(text, token) {
  const hits = [];
  let from = 0;
  while (from < text.length) {
    const idx = text.indexOf(token, from);
    if (idx === -1) break;
    if (!isWordChar(text[idx - 1]) && !isWordChar(text[idx + token.length])) {
      hits.push(idx);
    }
    from = idx + token.length;
  }
  return hits;
}

export function findQueryRoutes(text) {
  const hits = [];
  const patterns = ["'/query'", '"/query"', '`/query`', "'/query/", '"/query/'];
  for (const needle of patterns) {
    if (text.includes(needle)) hits.push({ kind: 'query-route', needle });
  }
  return hits;
}

export function findForbiddenSchemas(text) {
  const hits = [];
  for (const name of FORBIDDEN_SCHEMA_NAMES) {
    if (findBareToken(text, name).length > 0) {
      hits.push({ kind: 'forbidden-schema', name });
    }
  }
  let from = 0;
  while (from < text.length) {
    const idx = text.indexOf(FORBIDDEN_SCHEMA_PREFIX, from);
    if (idx === -1) break;
    if (!isWordChar(text[idx - 1])) {
      hits.push({ kind: 'forbidden-schema', name: FORBIDDEN_SCHEMA_PREFIX });
    }
    from = idx + FORBIDDEN_SCHEMA_PREFIX.length;
  }
  return hits;
}

export function findSecretLiterals(text) {
  const hits = [];
  for (const rule of SECRET_LITERALS) {
    if (rule.re.test(text)) hits.push({ kind: 'secret-literal', id: rule.id });
  }
  return hits;
}

export function findSemanticQueueMethods(text, relPosix) {
  if (!relPosix.startsWith('packages/queue-boundary/')) return [];
  if (relPosix.endsWith('src/index.ts') && text.includes('FORBIDDEN_QUEUE_EXPORTS')) {
    return QUEUE_METHOD_RE.test(text.replace(/FORBIDDEN_QUEUE_EXPORTS[\s\S]*?;/, ''))
      ? [{ kind: 'semantic-queue-method' }]
      : [];
  }
  return QUEUE_METHOD_RE.test(text) ? [{ kind: 'semantic-queue-method' }] : [];
}

function importSpecifiers(text) {
  const specs = [];
  const re =
    /(?:import|export)\s+(?:type\s+)?(?:[^'";]+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = re.exec(text))) {
    specs.push(match[1] || match[2]);
  }
  return specs;
}

export function findBoundaryViolations(text, relPosix) {
  const hits = [];
  const inPackage = relPosix.startsWith('packages/');
  for (const spec of importSpecifiers(text)) {
    const inDeployment = relPosix.startsWith('packages/deployment/');
    if (
      inPackage &&
      !inDeployment &&
      (spec === '@agentdb/api' || spec === '@agentdb/coordinator')
    ) {
      hits.push({ kind: 'package-to-service', spec });
    }
    if (
      inPackage &&
      !inDeployment &&
      (spec.includes('/services/') || spec.startsWith('../../services/'))
    ) {
      hits.push({ kind: 'package-to-service', spec });
    }
    if (spec.includes('/src/') && spec.includes('@agentdb/')) {
      hits.push({ kind: 'package-internal', spec });
    }
    if (inPackage && /(?:\.\.\/)+[a-z0-9-]+\/src\//.test(spec)) {
      hits.push({ kind: 'package-internal', spec });
    }
  }
  return hits;
}

export function isSecretFilename(relPosix) {
  const name = basename(relPosix);
  if (SECRET_FILE_NAMES.has(name)) return true;
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  return SECRET_FILE_EXT.has(ext);
}

function shouldScanText(relPosix) {
  const ext = relPosix.includes('.') ? relPosix.slice(relPosix.lastIndexOf('.')) : '';
  if (!TEXT_EXT.has(ext)) return false;
  if (relPosix.includes('/node_modules/') || relPosix.startsWith('node_modules/')) return false;
  if (relPosix.includes('/dist/') || relPosix.startsWith('dist/')) return false;
  return true;
}

export async function walkRoots(rootDir, roots) {
  const files = [];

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
      files.push({ full, rel: relative(rootDir, full).split(sep).join('/') });
    }
  }

  for (const root of roots) {
    const target = join(rootDir, root);
    const info = await stat(target).catch(() => null);
    if (!info) continue;
    if (info.isFile()) {
      files.push({ full: target, rel: relative(rootDir, target).split(sep).join('/') });
    } else {
      await walk(target);
    }
  }
  return files;
}

export async function scanScope(rootDir, options = {}) {
  const roots = options.roots ?? PRODUCT_ROOTS;
  const files = await walkRoots(rootDir, roots);
  const findings = [];

  for (const file of files) {
    if (isSecretFilename(file.rel)) {
      findings.push({ file: file.rel, kind: 'secret-file' });
    }
    if (!shouldScanText(file.rel)) continue;
    const text = await readFile(file.full, 'utf8');
    for (const hit of findQueryRoutes(text)) findings.push({ file: file.rel, ...hit });
    for (const hit of findForbiddenSchemas(text)) findings.push({ file: file.rel, ...hit });
    for (const hit of findSecretLiterals(text)) findings.push({ file: file.rel, ...hit });
    for (const hit of findSemanticQueueMethods(text, file.rel))
      findings.push({ file: file.rel, ...hit });
    for (const hit of findBoundaryViolations(text, file.rel))
      findings.push({ file: file.rel, ...hit });
  }

  const aliases = await scanTree(rootDir, { roots: PRODUCT_ROOTS });
  for (const hit of aliases) {
    findings.push({ file: hit.file, kind: 'forbidden-alias', alias: hit.alias });
  }
  return findings;
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const findings = await scanScope(repoRoot);
  if (findings.length > 0) {
    for (const hit of findings) {
      console.error(
        `${hit.file}: ${hit.kind}${hit.name || hit.spec || hit.alias || hit.id ? ` ${hit.name || hit.spec || hit.alias || hit.id}` : ''}`,
      );
    }
    process.exit(1);
  }
  console.log(
    'scope ok: product folders scanned, no query/schema/secret/alias/queue-semantics hits',
  );
}
