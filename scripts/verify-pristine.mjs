import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// Resolve each tool's JS entry point so we can spawn it with `process.execPath`
// and `shell:false` on every platform. pnpm/npm are `.cmd` shims on Windows and
// cannot be spawned with shell:false (EINVAL); invoking the underlying JS entry
// directly is portable and carries no shell-injection surface.
const nodeBin = (rel) => join(repoRoot, 'node_modules', ...rel.split('/'));
const PRETTIER = nodeBin('prettier/bin/prettier.cjs');
const ESLINT = nodeBin('eslint/bin/eslint.js');
const TSC = nodeBin('typescript/bin/tsc');
const VITEST = nodeBin('vitest/vitest.mjs');

export const PRISTINE_STEPS = [
  { name: 'clean', bin: process.execPath, args: [join(repoRoot, 'scripts', 'clean.mjs')] },
  { name: 'format:check', bin: process.execPath, args: [PRETTIER, '--check', '.'] },
  { name: 'lint', bin: process.execPath, args: [ESLINT, '.'] },
  {
    name: 'check:roles',
    bin: process.execPath,
    args: [join(repoRoot, 'scripts', 'check-role-contract.mjs')],
  },
  {
    name: 'check:scope',
    bin: process.execPath,
    args: [join(repoRoot, 'scripts', 'check-scope.mjs')],
  },
  { name: 'typecheck', bin: process.execPath, args: [TSC, '-b', '--pretty', 'false'] },
  { name: 'build', bin: process.execPath, args: [TSC, '-b'] },
  { name: 'test', bin: process.execPath, args: [VITEST, 'run'] },
  {
    name: 'import-smoke',
    bin: process.execPath,
    args: [join(repoRoot, 'tests', 'workspace', 'import-smoke.mjs')],
  },
  {
    name: 'verify:clean-build',
    bin: process.execPath,
    args: [join(repoRoot, 'scripts', 'verify-clean-build.mjs')],
  },
];

function run(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: repoRoot,
      env: process.env,
      shell: false,
      windowsHide: true,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`${bin} ${args.join(' ')} exited ${code}`));
        return;
      }
      resolve();
    });
  });
}

export async function assertWorktreeClean() {
  const stdout = await new Promise((resolve, reject) => {
    const child = spawn('git', ['status', '--porcelain'], {
      cwd: repoRoot,
      env: process.env,
      shell: false,
      windowsHide: true,
    });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`git status exited ${code}`));
        return;
      }
      resolve(out);
    });
  });
  const dirty = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (dirty.length > 0) {
    throw new Error(`verify-pristine left a dirty worktree:\n${dirty.join('\n')}`);
  }
}

export async function runPristineVerification() {
  for (const step of PRISTINE_STEPS) {
    await run(step.bin, step.args);
  }
  await assertWorktreeClean();
  console.log('pristine verification ok');
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  runPristineVerification().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  });
}
