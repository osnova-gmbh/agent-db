import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const TSC = join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: false,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited ${result.status ?? 'null'}`);
  }
}

const distSample = join(repoRoot, 'packages', 'db-core', 'dist', 'index.js');

run(process.execPath, [join(repoRoot, 'scripts', 'clean.mjs')]);
if (existsSync(distSample)) {
  throw new Error('clean left packages/db-core/dist/index.js in place');
}

run(process.execPath, [TSC, '-b']);
if (!existsSync(distSample)) {
  throw new Error('tsc -b did not emit packages/db-core/dist/index.js');
}

run(process.execPath, [TSC, '-b']);
if (!existsSync(distSample)) {
  throw new Error('incremental tsc -b removed packages/db-core/dist/index.js');
}

console.log('clean + incremental build verified');
