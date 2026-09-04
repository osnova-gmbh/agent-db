import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TEXT_SUFFIXES = new Set([
  '.py',
  '.md',
  '.txt',
  '.toml',
  '.cfg',
  '.ini',
  '.yaml',
  '.yml',
  '.json',
  '.mustache',
  '.ts',
  '.js',
  '.mjs',
]);

export function normalizeLfFile(filePath) {
  const data = readFileSync(filePath);
  if (!data.includes(Buffer.from('\r\n'))) {
    return false;
  }
  writeFileSync(filePath, data.toString('utf8').replace(/\r\n/g, '\n'));
  return true;
}

export function normalizeLfTree(root, options = {}) {
  const protectedNames = new Set(options.protectedNames ?? []);
  let normalized = 0;
  for (const entry of walkFiles(root)) {
    const rel = entry.slice(root.length + 1);
    const top = rel.split(/[\\/]/)[0];
    if (protectedNames.has(top)) continue;
    const base = entry.split(/[\\/]/).pop() ?? '';
    const suffix = base.includes('.') ? base.slice(base.lastIndexOf('.')) : '';
    if (!TEXT_SUFFIXES.has(suffix) && !['.gitignore', '.openapi-generator-ignore'].includes(base)) {
      continue;
    }
    if (normalizeLfFile(entry)) normalized += 1;
  }
  return normalized;
}

function walkFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      files.push(...walkFiles(full));
    } else {
      files.push(full);
    }
  }
  return files;
}
