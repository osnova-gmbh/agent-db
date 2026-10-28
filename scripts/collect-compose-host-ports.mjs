import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const TEXT_EXT = new Set(['.ts', '.mjs', '.js', '.yaml', '.yml']);
const SKIP_DIR = new Set(['node_modules', 'dist', '.git', '.factory', '.tmp-factory']);

function toPosix(path) {
  return path.split(sep).join('/');
}

export function extractComposePublishPorts(text) {
  const ports = [];
  const publish = /['"]?\$\{POSTGRES_HOST_PORT:-(\d+)\}:5432['"]?|'(\d+):5432'/g;
  let match;
  while ((match = publish.exec(text))) {
    ports.push(Number(match[1] || match[2]));
  }
  return ports;
}

export function extractIsolatedTestHostPorts(text) {
  if (!/\bcomposeUp\b/.test(text)) return [];
  const ports = new Set();
  for (const match of text.matchAll(/POSTGRES_HOST_PORT:\s*['"](\d+)['"]/g)) {
    ports.add(Number(match[1]));
  }
  for (const match of text.matchAll(/POSTGRES_HOST_PORT:\s*String\((\w+)\)/g)) {
    const binding = new RegExp(`(?:const|let)\\s+${match[1]}\\s*=\\s*(\\d+)`);
    const literal = text.match(binding);
    if (literal) ports.add(Number(literal[1]));
  }
  return [...ports];
}

export function assertUniqueHostPorts(entries) {
  const byPort = new Map();
  for (const entry of entries) {
    const owners = byPort.get(entry.port) ?? [];
    owners.push(entry);
    byPort.set(entry.port, owners);
  }
  const collisions = [...byPort.entries()]
    .filter(([, owners]) => new Set(owners.map((item) => item.file)).size > 1)
    .map(([port, owners]) => ({
      port,
      files: [...new Set(owners.map((item) => item.file))].sort(),
    }));
  if (collisions.length > 0) {
    const detail = collisions.map((item) => `${item.port} -> ${item.files.join(', ')}`).join('; ');
    throw new Error(`compose host ports collide: ${detail}`);
  }
  return byPort;
}

async function walk(root, directory, files) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (SKIP_DIR.has(entry.name)) continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(root, absolute, files);
      continue;
    }
    const ext = entry.name.includes('.') ? entry.name.slice(entry.name.lastIndexOf('.')) : '';
    if (TEXT_EXT.has(ext)) files.push(absolute);
  }
}

export async function collectIsolatedComposeHostPorts(root) {
  const files = [];
  for (const folder of ['tests', 'infra/compose']) {
    await walk(root, join(root, folder), files);
  }
  const entries = [];
  for (const absolute of files) {
    const file = toPosix(relative(root, absolute));
    if (file.endsWith('compose-host-ports.static.test.ts')) continue;
    // pg-boss proofs copy compose.yaml and choose an ephemeral port in .env.
    // Their ignored generated copies do not declare another committed port.
    if (/^infra\/compose\/\.compose\.p0-[a-f0-9]{10}\.yaml$/.test(file)) continue;
    const text = await readFile(absolute, 'utf8');
    const ports = file.startsWith('infra/compose/')
      ? extractComposePublishPorts(text)
      : extractIsolatedTestHostPorts(text);
    for (const port of ports) entries.push({ file, port });
  }
  return entries.sort((a, b) => a.port - b.port || a.file.localeCompare(b.file));
}
