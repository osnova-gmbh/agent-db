import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SHADOW_CLIENT_MARKER } from './output-guard.mjs';

function walkFiles(root, files) {
  for (const name of readdirSync(root)) {
    const full = join(root, name);
    if (statSync(full).isDirectory()) {
      walkFiles(full, files);
    } else {
      files.push(full);
    }
  }
}

export function digestShadowTree(root, options = {}) {
  const ignore = new Set(options.ignore ?? [SHADOW_CLIENT_MARKER]);
  const hash = createHash('sha256');
  const files = [];
  walkFiles(root, files);
  files.sort();

  for (const file of files) {
    const rel = relative(root, file).replace(/\\/g, '/');
    if (ignore.has(rel)) continue;
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }

  return hash.digest('hex');
}
