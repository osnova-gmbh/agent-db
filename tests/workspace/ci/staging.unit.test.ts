import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { selection, selectTests } from '../../../scripts/staging-check.mjs';

const read = (file: string) => readFileSync(file, 'utf8');

describe('staging and batch promotion checks', () => {
  it('uses the remote destination and rejects an unverified main update in a mixed push', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agentdb-hook-'));
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    try {
      git('init', '-q', '-b', 'topic');
      mkdirSync(join(dir, 'scripts'));
      copyFileSync('scripts/pre-pr-check.mjs', join(dir, 'scripts/pre-pr-check.mjs'));
      git('add', 'scripts/pre-pr-check.mjs');
      git('-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '-qm', 'fixture');
      const sha = git('rev-parse', 'HEAD');
      const sh =
        process.platform === 'win32'
          ? resolve(git('--exec-path'), '../../../usr/bin/sh.exe')
          : 'sh';
      const hook = (input: string) =>
        spawnSync(sh, [resolve('.githooks/pre-push')], { cwd: dir, input, encoding: 'utf8' });
      const update = (branch: string) =>
        `refs/heads/topic ${sha} refs/heads/${branch} ${'0'.repeat(40)}\n`;
      expect(hook(update('topic') + update('staging')).status).toBe(0);
      const mixed = hook(update('staging') + update('main'));
      expect(mixed.status).toBe(1);
      expect(mixed.stderr).toContain('no pre-PR pass');
      expect(hook(`(delete) ${'0'.repeat(40)} refs/heads/topic ${sha}\n`).status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows Claude staging work, checks direct main pushes and directs features to staging', () => {
    const run = (command: string) =>
      spawnSync(process.execPath, ['scripts/hooks/claude-pre-pr.mjs'], {
        input: JSON.stringify({ cwd: tmpdir(), tool_input: { command } }),
      }).status;
    expect(run('git push origin HEAD:staging')).toBe(0);
    expect(run('git push origin main:topic')).toBe(0);
    expect(run('git push origin HEAD:refs/heads/main')).toBe(2);
    expect(run('gh pr create --base staging')).toBe(0);
    expect(run('gh pr create --base main --head staging')).toBe(0);
    expect(run('gh pr create -B main -H topic')).toBe(2);
  });

  it('selects file-loaded deployment checks for configuration-only changes', () => {
    for (const path of ['deploy/opentofu/example/main.tf', 'deploy/local/compose.yaml']) {
      expect(selection([path], [])).toContain('tests/workspace/deploy-modules.static.test.ts');
      expect(selection([path], [])).toContain('tests/workspace/ci/infrastructure.static.test.ts');
    }
    expect(selection(['infra/example.BICEP'], [])).toContain(
      'tests/workspace/ci/infrastructure.static.test.ts',
    );
    expect(selection(['infra/compose/pq.yaml'], [])).toContain(
      'tests/workspace/agentdb-launcher.unit.test.ts',
    );
  });

  it('includes changed tests and file-loaded contracts without selecting unrelated storage', () => {
    const test = 'tests/workspace/module-control.unit.test.ts';
    expect(selection([test], [])).toEqual([test]);
    expect(selection(['README.md'], [])).toEqual([]);
    expect(selection(['packages/deployment/src/modules/catalog.ts'], [test])).toEqual([
      'tests/workspace/approved-module.postgres.test.ts',
      'tests/workspace/core-functions.contract.test.ts',
      test,
    ]);
    expect(() => selection(['packages/example/src/uncovered.ts'], [])).toThrow(
      /focused regression/,
    );
    expect(selection(['migrations/core/new.sql'], [])).toContain(
      'tests/workspace/migration-runner.postgres.test.ts',
    );
  });

  it('checks the core function inventory whenever its inputs change', () => {
    const inventory = 'tests/workspace/core-functions.contract.test.ts';
    const focused = 'tests/workspace/queue-delivery.unit.test.ts';
    for (const path of [
      'migrations/core/20261223001300__human_decision_redrive_guard.sql',
      'scripts/core-function-inventory.mjs',
      'docs/db/core-function-inventory.txt',
    ])
      expect(selection([path], [])).toContain(inventory);
    for (const path of [
      'packages/database/src/queue-delivery/mutate.ts',
      'packages/contracts/src/catalog.ts',
      'services/coordinator/src/main.ts',
    ])
      expect(selection([path], [focused])).toEqual([inventory, focused]);
    // The inventory check is not a focused regression for product code.
    expect(() => selection(['packages/database/src/queue-delivery/mutate.ts'], [])).toThrow(
      /focused regression/,
    );
    // Calls are read from TypeScript sources only, never from tests or scripts.
    expect(selection(['tests/workspace/queue-delivery.unit.test.ts'], [])).not.toContain(inventory);
    expect(selection(['README.md'], [])).toEqual([]);
  });

  it('limits deployment modules without losing mixed PR coverage', async () => {
    const deployment = ['install', 'initialize', 'registry', 'session'].map(
      (name) => `packages/deployment/src/modules/${name}.ts`,
    );
    const focused = [
      'tests/workspace/approved-module.postgres.test.ts',
      'tests/workspace/core-functions.contract.test.ts',
      'tests/workspace/installation-control.postgres.test.ts',
      'tests/workspace/module-contract.unit.test.ts',
      'tests/workspace/module-maintenance.unit.test.ts',
    ];
    for (const path of deployment) expect(await selectTests([path])).toEqual(focused);
    expect(await selectTests(deployment)).toEqual(focused);

    // Exercise the real Vitest graph for unrelated sources in the same diff.
    const edited = 'tests/workspace/module-control.unit.test.ts';
    const mixed = await selectTests([
      ...deployment,
      'packages/artifact-store/src/s3-store.ts',
      'tests/workspace/packaged-runtime-artifacts.helpers.ts',
      edited,
    ]);
    expect(mixed).toEqual(
      expect.arrayContaining([
        ...focused,
        edited,
        'tests/workspace/artifact-store-s3.object-store.test.ts',
        'tests/workspace/packaged-runtime.stack.test.ts',
      ]),
    );
  }, 90_000);

  it('checks the merge result for staging and requires full pre-merge qualification for main', () => {
    const staging = read('.github/workflows/staging.yml');
    const main = read('.github/workflows/ci.yml');
    expect(staging).toContain("branches: [staging, 'reconcile/**']");
    expect(staging).toContain('github.event.pull_request.base.sha');
    expect(staging).toContain('github.event.merge_group.base_sha');
    expect(staging).toContain('github.event.before');
    expect(staging).toContain('pnpm check:staging "$BASE_SHA"');
    expect(staging).not.toMatch(/s3-test-server|pnpm pre-pr/);
    expect(main).toContain("branches-ignore: [staging, 'reconcile/**']");
    expect(main).not.toContain("if: github.event_name != 'pull_request'");
    expect(main).toContain('test "$STACK_RESULT" = success');
    expect(main).toContain('test "$BACKUP_RESTORE_RESULT" = success');
    expect(main).toContain("if (context.eventName !== 'push') return false");
    expect(main).toContain("a.name === 'validated-tree-' + commit.tree.sha");
  });
});
