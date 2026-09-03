import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertInitiallyPristine,
  snapshotWorktree,
  worktreeSnapshotsEqual,
} from '../../scripts/verify-gates.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = new Set<string>();

afterEach(async () => {
  for (const fixture of fixtures) {
    await rm(fixture, { recursive: true, force: true });
  }
  fixtures.clear();
});

function git(root: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd: root,
      shell: false,
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`git ${args.join(' ')} exited ${code}: ${stderr}`));
    });
  });
}

async function repositoryFixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'agentdb-verify-'));
  fixtures.add(root);
  await git(root, ['init', '--initial-branch=main']);
  await writeFile(join(root, 'tracked.txt'), 'committed\n');
  await git(root, ['add', 'tracked.txt']);
  await git(root, [
    '-c',
    'user.name=AgentDb Tests',
    '-c',
    'user.email=agentdb-tests@example.invalid',
    'commit',
    '-m',
    'fixture',
  ]);
  return root;
}

describe('verification worktree snapshots', () => {
  it('detects content changes inside already dirty tracked and untracked files', async () => {
    const root = await repositoryFixture();
    await writeFile(join(root, 'tracked.txt'), 'dirty before\n');
    await writeFile(join(root, 'untracked.txt'), 'untracked before\n');
    const before = await snapshotWorktree(root);

    await writeFile(join(root, 'tracked.txt'), 'dirty after\n');
    await writeFile(join(root, 'untracked.txt'), 'untracked after\n');
    const after = await snapshotWorktree(root);

    expect(after.status).toBe(before.status);
    expect(worktreeSnapshotsEqual(before, after)).toBe(false);

    await writeFile(join(root, 'tracked.txt'), 'dirty before\n');
    await writeFile(join(root, 'untracked.txt'), 'untracked before\n');
    expect(worktreeSnapshotsEqual(before, await snapshotWorktree(root))).toBe(true);
  });

  it('distinguishes initially pristine and pre-staged worktrees', async () => {
    const root = await repositoryFixture();
    const pristine = await snapshotWorktree(root);
    expect(() => assertInitiallyPristine(pristine)).not.toThrow();

    await writeFile(join(root, 'tracked.txt'), 'staged\n');
    const unstaged = await snapshotWorktree(root);
    expect(() => assertInitiallyPristine(unstaged)).toThrow(/initially clean/);
    await git(root, ['add', 'tracked.txt']);
    expect(worktreeSnapshotsEqual(unstaged, await snapshotWorktree(root))).toBe(false);
  });

  it('wires verify and verify:pristine to distinct modes', async () => {
    const manifest = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'));
    expect(manifest.scripts.verify).toBe('node scripts/verify-pristine.mjs');
    expect(manifest.scripts['verify:pristine']).toBe('node scripts/verify-pristine.mjs --pristine');
  });
});
