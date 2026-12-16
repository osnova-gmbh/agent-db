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
    expect(ci).toContain('name: backup-restore');
    expect(ci).toContain('recovery-freeze-backup.postgres.test.ts');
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
    expect(EXACT_ROLE_NAMES).toHaveLength(10);
  });

  it('fails closed when the Docker executable exists but the daemon command fails', async () => {
    await expect(
      preflightDocker({ ...process.env, AGENTDB_DOCKER_BIN: process.execPath }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });

  it('does not suppress tests with skip, todo, or only', async () => {
    const workspace = join(repoRoot, 'tests', 'workspace');
    const sources = (await readdir(workspace)).filter((name) => name.endsWith('.test.ts')).sort();
    expect(sources).toHaveLength(261);
    // Tenant isolation of shared workers and the shared queue run on every PR.
    for (const isolation of [
      'worker-tenant-binding.postgres.test.ts',
      'tenant-fair-dispatch.postgres.test.ts',
      'tenant-fair-dispatch.unit.test.ts',
      'queue-payload-contract.unit.test.ts',
      'queue-payload-adapter.unit.test.ts',
    ])
      expect(sources).toContain(isolation);
    expect(sources).toContain('database-unique-conflicts.unit.test.ts');
    expect(sources).toContain('jwt-mldsa.unit.test.ts');
    for (const migrationContract of [
      'migration-slots.unit.test.ts',
      'module-platform-contract.unit.test.ts',
      'module-platform-contract.postgres.test.ts',
      'invoice-format2-bundle.postgres.test.ts',
    ])
      expect(sources).toContain(migrationContract);
    for (const messaging of [
      'client-release.contract.test.ts',
      'message-batch-admission.unit.test.ts',
      'message-batch-dispatcher.unit.test.ts',
      'message-batch.postgres.test.ts',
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
      'messaging.postgres.test.ts',
    ])
      expect(sources).toContain(messaging);
    expect(sources).toContain('failure-retry-hint.unit.test.ts');
    expect(sources).toContain('registration-readback.unit.test.ts');
    expect(sources).toContain('invoice-migration-lineages.postgres.test.ts');
    expect(sources).toContain('invoice-review.postgres.test.ts');
    expect(sources).toContain('invoice-review-attestation.unit.test.ts');
    expect(sources).toContain('named-database-install.postgres.test.ts');
    expect(sources).toContain('effect-capability-grants.unit.test.ts');
    expect(sources).toContain('effect-capability-grants.postgres.test.ts');
    expect(sources).toContain('capability-administration.unit.test.ts');
    expect(sources).toContain('capability-administration.postgres.test.ts');
    expect(sources).toContain('internal-errors.unit.test.ts');
    expect(sources).toContain('artifact-upload-errors.unit.test.ts');
    expect(sources).toContain('universal-policy.contract.test.ts');
    expect(sources).toContain('universal-policy.postgres.test.ts');
    expect(sources).toContain('universal-policy-evidence.postgres.test.ts');
    expect(sources).toContain('universal-policy-freshness.postgres.test.ts');
    expect(sources).toContain('universal-policy-identity.postgres.test.ts');
    expect(sources).toContain('universal-policy-reviews.postgres.test.ts');
    expect(sources).toContain('universal-policy-late.postgres.test.ts');
    expect(sources).toContain('universal-policy-late-rejections.postgres.test.ts');
    expect(sources).toContain('universal-policy-worker.postgres.test.ts');
    expect(sources).toContain('wait-continuation.postgres.test.ts');
    expect(sources).toContain('queued-wait-continuation.postgres.test.ts');
    expect(sources).toContain('wait-requirement-authority.postgres.test.ts');
    expect(sources).toContain('publication-repairs.unit.test.ts');
    expect(sources).toContain('database-deadline-transactions.unit.test.ts');
    expect(sources).toContain('cohort-lifecycle-api.postgres.test.ts');
    expect(sources).toContain('runtime-policy.postgres.test.ts');
    expect(sources).toContain('runtime-policy-fixture-cap.unit.test.ts');
    expect(sources).toContain('runtime-journal-artifacts.postgres.test.ts');
    expect(sources).toContain('settings-alias-compatibility.unit.test.ts');
    expect(sources).toContain('invoice-current-release.cross-repo.test.ts');
    expect(await readFile(join(repoRoot, 'vitest.invoice-release.config.ts'), 'utf8')).toContain(
      'tests/workspace/invoice-current-release.cross-repo.test.ts',
    );
    expect(sources).toContain('invoice-queue-page.cross-repo.test.ts');
    expect(await readFile(join(repoRoot, 'vitest.queue-profile.config.ts'), 'utf8')).toContain(
      'tests/workspace/invoice-queue-page.cross-repo.test.ts',
    );
    expect(sources).toContain('settled-action-evidence.postgres.test.ts');
    expect(sources).toContain('terminal-processing-admission.unit.test.ts');
    expect(sources).toContain('module-maintenance.unit.test.ts');
    expect(sources).toContain('publication-artifact-reuse.postgres.test.ts');
    expect(sources).toContain('worker-pool-claim.postgres.test.ts');
    expect(sources).toContain('worker-pool-legacy.postgres.test.ts');
    expect(sources).toContain('coordinator-action-heartbeat.unit.test.ts');
    expect(sources).toContain('queue-search-path.postgres.test.ts');
    expect(sources).toContain('managed-decision-recovery.postgres.test.ts');
    expect(sources).toContain('checkpoint-publication-recovery.postgres.test.ts');
    expect(sources).toContain('module-client-types.unit.test.ts');
    expect(sources).toContain('resource-conventions.unit.test.ts');
    expect(sources).toContain('resource-client-types.unit.test.ts');
    expect(sources).toContain('resource-conventions.postgres.test.ts');
    expect(sources).toContain('module-semantic-contract.unit.test.ts');
    expect(sources).toContain('module-semantic-contract.postgres.test.ts');
    expect(
      sources.every((name) =>
        /\.(unit|static|meta|contract|arch|postgres|object-store|stack|cross-repo)\.test\.ts$/.test(
          name,
        ),
      ),
    ).toBe(true);
    expect(sources.join('\n')).not.toMatch(/(?:^|\n)(?:m\d|gate-slice|sprint-)/i);
    // This scanner fixture intentionally contains literal skip/only/todo examples.
    for (const name of sources.filter((name) => name !== 'antisuppression.meta.test.ts')) {
      const text = await readFile(join(workspace, name), 'utf8');
      expect(text).not.toMatch(/\b(it|describe|test)\.(skip|todo|only)\s*\(/);
    }
  });
});
