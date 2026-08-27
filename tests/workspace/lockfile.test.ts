import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EXPECTED_PACKAGE_MANAGER,
  assertLockfileContract,
  assertLockfileDriftRejected,
  readLockfileContract,
} from '../../scripts/check-lockfile.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('package manager lockfile', () => {
  it('pins pnpm and covers the A-001 workspace importers', async () => {
    const contract = await readLockfileContract(root);
    expect(contract.packageManager).toBe(EXPECTED_PACKAGE_MANAGER);
    expect(contract.workspaceGlobs).toEqual(['packages/*', 'services/*', 'tests/*']);
  });

  it('rejects lockfile drift without mutating the tracked tree', async () => {
    await expect(assertLockfileDriftRejected(root)).resolves.toMatchObject({ rejected: true });
  }, 60_000);

  it('fails the contract when the package manager pin is removed', async () => {
    expect(() =>
      assertLockfileContract({
        packageManager: 'npm@10.0.0',
        lockfileText:
          'lockfileVersion: 9.0\nservices/api:\nservices/coordinator:\npackages/contracts:\n',
        workspaceGlobs: ['packages/*'],
      }),
    ).toThrow('packageManager "npm@10.0.0" is unsupported; expected pnpm@10.28.0.');
  });

  it('keeps the lockfile command in CI and not in the first-run README fence', async () => {
    const [workflow, readme, manifestText] = await Promise.all([
      readFile(join(root, '.github', 'workflows', 'ci.yml'), 'utf8'),
      readFile(join(root, 'README.md'), 'utf8'),
      readFile(join(root, 'package.json'), 'utf8'),
    ]);
    const manifest = JSON.parse(manifestText) as { scripts: Record<string, string> };
    expect(manifest.scripts['check:lockfile']).toBe('node scripts/check-lockfile.mjs');
    expect(workflow).toContain('pnpm check:lockfile');
    expect(workflow.indexOf('pnpm check:lockfile')).toBeLessThan(workflow.indexOf('pnpm verify'));
    expect(readme).not.toMatch(/```text[\s\S]*pnpm check:lockfile/);
  });
});
