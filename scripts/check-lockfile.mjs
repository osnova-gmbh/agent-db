import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXPECTED_PACKAGE_MANAGER = 'pnpm@10.28.0';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function pnpmBin() {
  const names = process.platform === 'win32' ? ['pnpm.cmd', 'pnpm.exe', 'pnpm'] : ['pnpm'];
  if (process.env.PNPM_HOME) {
    for (const name of names) {
      const candidate = join(process.env.PNPM_HOME, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return names[0];
}

function runPnpm(args, cwd) {
  const execPath = process.env.npm_execpath;
  const command = execPath
    ? { bin: process.execPath, argv: [execPath, ...args], shell: false }
    : { bin: pnpmBin(), argv: args, shell: process.platform === 'win32' };
  return new Promise((resolve, reject) => {
    const child = spawn(command.bin, command.argv, {
      cwd,
      env: process.env,
      shell: command.shell,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
}

export function assertLockfileContract({ packageManager, lockfileText, workspaceGlobs }) {
  if (packageManager !== EXPECTED_PACKAGE_MANAGER) {
    throw new Error(
      `packageManager ${JSON.stringify(packageManager)} is unsupported; expected ${EXPECTED_PACKAGE_MANAGER}.`,
    );
  }
  if (!lockfileText.includes('lockfileVersion:')) {
    throw new Error('pnpm-lock.yaml is missing a lockfileVersion header');
  }
  for (const glob of workspaceGlobs) {
    if (!lockfileText.includes(glob.replace('/*', '/'))) {
      throw new Error(`pnpm-lock.yaml is missing importers for ${glob}`);
    }
  }
  if (!lockfileText.includes('services/api:') || !lockfileText.includes('services/coordinator:')) {
    throw new Error('pnpm-lock.yaml is missing the A-001 service importers');
  }
}

export async function readLockfileContract(root = repoRoot) {
  const [manifestText, lockfileText, workspaceText] = await Promise.all([
    readFile(join(root, 'package.json'), 'utf8'),
    readFile(join(root, 'pnpm-lock.yaml'), 'utf8'),
    readFile(join(root, 'pnpm-workspace.yaml'), 'utf8'),
  ]);
  const manifest = JSON.parse(manifestText);
  const workspaceGlobs = workspaceText
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^-\s+/, ''))
    .filter((line) => line.includes('/'));
  assertLockfileContract({
    packageManager: manifest.packageManager,
    lockfileText,
    workspaceGlobs,
  });
  return { packageManager: manifest.packageManager, workspaceGlobs };
}

function shouldCopy(source) {
  const rel = relative(repoRoot, source).replaceAll('\\', '/');
  if (rel.startsWith('..')) return false;
  return !rel
    .split('/')
    .some((part) =>
      [
        '.git',
        'node_modules',
        'dist',
        '.verification',
        '.factory',
        '.factory-tmp',
        '.tmp-factory',
      ].includes(part),
    );
}

export async function assertOfflineFrozenInstall(root = repoRoot) {
  const result = await runPnpm(['install', '--offline', '--frozen-lockfile'], root);
  if (result.code !== 0) {
    throw new Error(`offline frozen-lockfile install failed:\n${result.stdout}\n${result.stderr}`);
  }
}

export async function assertLockfileDriftRejected(root = repoRoot) {
  const tempRoot = await mkdtemp(join(tmpdir(), 'agentdb-lockfile-'));
  const workspace = join(tempRoot, 'workspace');
  try {
    await cp(root, workspace, {
      recursive: true,
      filter: (source) => shouldCopy(source),
    });
    const manifestPath = join(workspace, 'services', 'api', 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.dependencies = { ...manifest.dependencies, pg: '0.0.0-lockfile-drift' };
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const result = await runPnpm(['install', '--offline', '--frozen-lockfile'], workspace);
    if (result.code === 0) {
      throw new Error('frozen install unexpectedly accepted workspace manifest drift');
    }
    return { rejected: true, code: result.code };
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  Promise.resolve()
    .then(async () => {
      await readLockfileContract();
      await assertOfflineFrozenInstall();
      process.stdout.write('offline frozen-lockfile install passed\n');
      await assertLockfileDriftRejected();
      process.stdout.write('lockfile-drift rejection passed\n');
    })
    .catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exitCode = 1;
    });
}
