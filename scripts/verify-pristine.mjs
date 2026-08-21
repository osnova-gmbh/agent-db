import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const pnpmBin = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

export const PRISTINE_STEPS = [
  { name: 'clean', bin: process.execPath, args: [join(repoRoot, 'scripts', 'clean.mjs')] },
  { name: 'format:check', bin: pnpmBin, args: ['format:check'] },
  { name: 'lint', bin: pnpmBin, args: ['lint'] },
  { name: 'check:roles', bin: pnpmBin, args: ['check:roles'] },
  { name: 'check:scope', bin: pnpmBin, args: ['check:scope'] },
  { name: 'typecheck', bin: pnpmBin, args: ['typecheck'] },
  { name: 'build', bin: pnpmBin, args: ['build'] },
  { name: 'test', bin: pnpmBin, args: ['test'] },
  { name: 'import-smoke', bin: pnpmBin, args: ['import-smoke'] },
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
      // pnpm/npm are .cmd shims on Windows and cannot be spawned with
      // shell:false (EINVAL). The args are fixed literals from PRISTINE_STEPS,
      // so shell:true on Windows carries no injection surface.
      shell: process.platform === 'win32',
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
