import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXACT_ROLE_NAMES } from '../../scripts/check-role-contract.mjs';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import { loadGateManifest, PRISTINE_STEPS } from '../../scripts/verify-pristine.mjs';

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

describe('verification and CI wiring contract', () => {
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

  it('wires canonical execution tiers and architecture gating into CI', async () => {
    const ci = await readFile(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    const suites = [
      { project: 'unit', check: 'unit' },
      { project: 'contract', check: 'contract' },
      { project: 'architecture', check: 'architecture' },
      { project: 'postgres', check: 'database-integration' },
      { project: 'object-store', check: 'object-store' },
      { project: 'stack', check: 'end-to-end' },
    ];
    for (const { project, check } of suites) {
      expect(ci).toContain(`name: ${check}`);
      expect(ci).toContain(`pnpm test:${project}`);
      expect(ci).toContain(`- ${check}`);
    }
    const database = ci.split('\n  database-integration:')[1]?.split(/\n  [\w-]+:/)[0];
    expect(database).toContain('run: node tests/transport/pq.integration.mjs');
    expect(database).toContain('AGENTDB_PQ_TEST_IMAGE: agentdb-postgres:17');
    expect(ci).toContain('name: backup-restore');
    expect(ci).toContain('backup-restore.postgres.test.ts');
    expect(ci).toContain('- backup-restore');
    expect(ci).toContain('name: validate');
    expect(ci).toContain('name: Require every product CI suite');
    expect(ci).toContain('name: dependency-audit');
    expect(ci).toContain('- dependency-audit');
    expect(ci).toContain('AUDIT_RESULT: ${{ needs.dependency-audit.result }}');
    expect(ci).toContain('test "$AUDIT_RESULT" = success');
    expect(ci.match(/needs: architecture/g)).toHaveLength(4);
    expect(ci.match(/if: always\(\)/g)).toHaveLength(6);
  });

  it('keeps dependency audit fail-closed and isolated from host credentials', async () => {
    const ci = await readFile(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    const audit = ci.split('  dependency-audit:')[1]?.split('\n  unit:')[0];
    expect(audit).toBeDefined();
    for (const control of [
      'persist-credentials: false',
      'contents: read',
      'corepack prepare pnpm@10.28.0',
      '--cap-drop ALL',
      '--security-opt no-new-privileges',
      '--read-only',
      'NPM_CONFIG_USERCONFIG=/tmp/empty-npmrc',
      '--exclude=.npmrc',
      '--exclude=.pnpmfile.cjs',
      '--frozen-lockfile --ignore-scripts',
      '--ignore-pnpmfile',
      'candidate-controlled pnpm.auditConfig is not allowed',
      'candidate-controlled workspace auditConfig is not allowed',
      'pnpm audit --audit-level=low',
      '--ignore-registry-errors=false',
      '--registry=https://registry.npmjs.org/',
    ]) {
      expect(audit).toContain(control);
    }
    expect(audit).not.toMatch(/secrets\.|github\.token|GH_TOKEN|GITHUB_TOKEN/);
  });

  it('retires factory entry points while retaining product verification', async () => {
    const retired = new Set([
      '.factory-scripts',
      'agent.yaml',
      'eval.yaml',
      'factory.yaml',
      'learned-config.yaml',
      'orchestrator.yaml',
      'init-slice-a.md',
    ]);
    expect((await readdir(repoRoot)).filter((name) => retired.has(name))).toEqual([]);
    expect(await readdir(join(repoRoot, '.github'))).not.toContain('codex');
    const workflows = await readdir(join(repoRoot, '.github', 'workflows'));
    expect(workflows).not.toContain('pr-validation.yml');
    for (const name of workflows) {
      const content = await readFile(join(repoRoot, '.github', 'workflows', name), 'utf8');
      expect(content).not.toMatch(/\.factory-scripts|codex-factory|sprint-001-scheduler/);
    }
    const manifest = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'));
    expect(Object.keys(manifest.scripts).filter((name) => name.startsWith('archive:'))).toEqual([]);
    expect(manifest.scripts['gate:foundation']).toBe('node scripts/validate-foundation.mjs');
    expect(loadGateManifest().reportPath).toBe('.verification/gate-report.json');
  });

  it('runs the public role scanner command against the committed matrix', async () => {
    const result = await run(process.execPath, [join(repoRoot, 'scripts/check-role-contract.mjs')]);
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/role contract ok/);
    expect(EXACT_ROLE_NAMES).toHaveLength(11);
  });

  it('fails closed when the Docker executable exists but the daemon command fails', async () => {
    await expect(
      preflightDocker({ ...process.env, AGENTDB_DOCKER_BIN: process.execPath }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });

  it('does not suppress tests with skip, todo, or only', async () => {
    const workspace = join(repoRoot, 'tests', 'workspace');
    const sources = (await readdir(workspace)).filter((name) => name.endsWith('.test.ts')).sort();
    expect(sources).toHaveLength(197);
    for (const foundation of [
      'business-rules.postgres.test.ts',
      'compose-foundation.postgres.test.ts',
      'governance-hooks.postgres.test.ts',
      'governance-decision-scope.postgres.test.ts',
      'governance-receipt.postgres.test.ts',
      'governance-receipt.unit.test.ts',
      'hotpath-throughput.postgres.test.ts',
      'hotpath-throughput.unit.test.ts',
      'installation-control.postgres.test.ts',
      'migration-runner.postgres.test.ts',
      'modules-generic-policy.postgres.test.ts',
      'named-database-install.postgres.test.ts',
      'postgres-baseline.postgres.test.ts',
      'publication-fixture.postgres.test.ts',
      'queue-boundary.postgres.test.ts',
      'queue-install.postgres.test.ts',
      'backup-restore.postgres.test.ts',
      'roles-provision.postgres.test.ts',
      'routes-wave1.postgres.test.ts',
      'run-durability-chaos.postgres.test.ts',
      'run-pause-resume-durability.postgres.test.ts',
      'runtime-pools.postgres.test.ts',
      'tenant-fair-dispatch.unit.test.ts',
      'queue-payload-contract.unit.test.ts',
      'queue-payload-adapter.unit.test.ts',
      'database-unique-conflicts.unit.test.ts',
      'pq-postgres.unit.test.ts',
      'jwt-mldsa.unit.test.ts',
      'migration-slots.unit.test.ts',
      'migration-input.contract.test.ts',
      'component-compatibility.contract.test.ts',
      'security-boundaries.contract.test.ts',
      'module-platform-contract.unit.test.ts',
    ])
      expect(sources).toContain(foundation);
    for (const messaging of [
      'client-release.contract.test.ts',
      'message-batch-admission.unit.test.ts',
      'message-batch-dispatcher.unit.test.ts',
      'message-host.unit.test.ts',
      'messaging-client-query.contract.test.ts',
      'messaging-known-rejection.unit.test.ts',
      'messaging-limits.unit.test.ts',
      'messaging-list-fanout.unit.test.ts',
      'messaging-migration-validation.unit.test.ts',
      'messaging-receipts.unit.test.ts',
      'messaging-retention.unit.test.ts',
      'messaging-routes.unit.test.ts',
      'messaging-sql-errors.unit.test.ts',
    ])
      expect(sources).toContain(messaging);
    expect(
      sources.every((name) =>
        /\.(unit|static|meta|contract|arch|postgres|object-store|stack|cross-repo)\.test\.ts$/.test(
          name,
        ),
      ),
    ).toBe(true);
    expect(sources.join('\n')).not.toMatch(/(?:^|\n)(?:m\d|gate-slice|sprint-)/i);
    const ciTests = (await readdir(join(workspace, 'ci'))).filter((name) =>
      name.endsWith('.test.ts'),
    );
    expect(ciTests).toContain('infrastructure.static.test.ts');
    const allTests = [...sources, ...ciTests.map((name) => join('ci', name))];
    // This scanner fixture intentionally contains literal skip/only/todo examples.
    for (const name of allTests.filter((name) => name !== 'antisuppression.meta.test.ts')) {
      const text = await readFile(join(workspace, name), 'utf8');
      expect(text).not.toMatch(/\b(it|describe|test)\.(skip|todo|only)\s*\(/);
    }
  });
});
