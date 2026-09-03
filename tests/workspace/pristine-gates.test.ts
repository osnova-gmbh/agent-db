import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXACT_ROLE_NAMES } from '../../scripts/check-role-contract.mjs';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import { PRISTINE_STEPS } from '../../scripts/verify-pristine.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function run(bin: string, args: string[]) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: repoRoot,
      env: process.env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('pristine gate contract', () => {
  it('lists every blocking step including roles and the real test suite', () => {
    expect(PRISTINE_STEPS.map((step) => step.name)).toEqual([
      'clean',
      'format:check',
      'lint',
      'check:spec-provenance',
      'check:roles',
      'check:scope',
      'check:antisuppression',
      'typecheck',
      'build',
      'compose-pg17',
      'pgboss-spike',
      'roles-pg17',
      'migration-runner-pg17',
      'queue-audit-pg17',
      'runtime-pools-pg17',
      'foundation-pg17',
      'test',
      'import-smoke',
      'verify:clean-build',
    ]);
  });

  it('wires five independently named suites and architecture gating into CI', async () => {
    const ci = await readFile(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    const suites = [
      'unit',
      'contract',
      'architecture',
      'database-integration',
      'backup-restore',
      'end-to-end',
    ];
    for (const suite of suites) {
      expect(ci).toContain(`name: ${suite}`);
      if (suite !== 'backup-restore') {
        expect(ci).toContain(`pnpm test:${suite}`);
      } else {
        expect(ci).toContain('m5-recovery-freeze.test.ts');
      }
      expect(ci).toContain(`- ${suite}`);
    }
    expect(ci).toContain('name: validate');
    expect(ci).toContain('name: Require every product CI suite');
    expect(ci.match(/needs: architecture/g)).toHaveLength(3);
    expect(ci.match(/if: always\(\)/g)).toHaveLength(4);
  });

  it('runs the public role scanner command against the committed matrix', async () => {
    const result = await run(process.execPath, [join(repoRoot, 'scripts/check-role-contract.mjs')]);
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/role contract ok/);
    expect(EXACT_ROLE_NAMES).toHaveLength(10);
  });

  it('fails closed when the Docker executable exists but the daemon command fails', async () => {
    await expect(
      preflightDocker({ ...process.env, AGENTDB_DOCKER_BIN: process.execPath }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });

  it('does not suppress tests with skip, todo, or only', async () => {
    const sources = [
      'tests/workspace/compose-postgres.test.ts',
      'tests/workspace/compose-host-ports.test.ts',
      'tests/workspace/component-compatibility.test.ts',
      'tests/workspace/pgboss-spike.test.ts',
      'tests/workspace/role-contract.test.ts',
      'tests/workspace/static-gates.test.ts',
      'tests/workspace/pristine-gates.test.ts',
      'tests/workspace/shell-lifecycle.test.ts',
      'tests/workspace/runtime-pools.test.ts',
      'tests/workspace/gate-manifest.test.ts',
      'tests/workspace/roles-provision.test.ts',
      'tests/workspace/migration-runner.test.ts',
      'tests/workspace/security-audit.test.ts',
      'tests/workspace/queue-install.test.ts',
      'tests/workspace/runtime-pools-pg17.test.ts',
      'tests/workspace/gate-slice-a-pg17.test.ts',
      'tests/workspace/toolchain-versions.test.ts',
      'tests/workspace/verify-worktree.test.ts',
      'tests/workspace/lockfile.test.ts',
      'tests/workspace/architecture-checks.test.ts',
    ];
    for (const rel of sources) {
      const text = await readFile(join(repoRoot, rel), 'utf8');
      expect(text).not.toMatch(/\b(it|describe|test)\.(skip|todo|only)\s*\(/);
    }
  });
});
