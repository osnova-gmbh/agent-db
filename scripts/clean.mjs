import { rm, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const ROOTS = ['packages', 'services', 'tests'];

async function walk(dir, onFile) {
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
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      if (entry.name === 'dist') {
        await rm(full, { recursive: true, force: true });
        continue;
      }
      await walk(full, onFile);
      continue;
    }
    if (entry.name.endsWith('.tsbuildinfo')) {
      await rm(full, { force: true });
    }
  }
}

for (const rel of ROOTS) {
  await walk(join(repoRoot, rel));
}

await rm(join(repoRoot, 'tsconfig.tsbuildinfo'), { force: true });
console.log('cleaned dist/ and *.tsbuildinfo');
