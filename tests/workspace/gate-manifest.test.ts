import { mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadGateManifest, runGate, runGateVerification } from '../../scripts/verify-gates.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const scratch = new Set<string>();

afterEach(async () => {
  for (const file of scratch) {
    await unlink(file).catch(() => undefined);
  }
  scratch.clear();
});

async function mutate(rel: string, mutateFn: (text: string) => string) {
  const path = join(repoRoot, rel);
  const original = await readFile(path, 'utf8');
  scratch.add(path);
  await writeFile(path, mutateFn(original));
  return async () => {
    await writeFile(path, original);
    scratch.delete(path);
  };
}

describe('gate manifest runner', () => {
  it('enumerates every Sprint 1 class with no skips', () => {
    const manifest = loadGateManifest();
    expect(manifest.gates.map((gate) => gate.id)).toEqual([
      'clean',
      'format:check',
      'lint',
      'check:normative',
      'check:roles',
      'check:scope',
      'check:antisuppression',
      'typecheck',
      'build',
      'postgres-image-contract',
      'postgres-image-lifecycle',
      'compose-pg17',
      'pgboss-spike',
      'roles-pg17',
      'migration-runner-pg17',
      'queue-audit-pg17',
      'runtime-pools-pg17',
      'gate:slice-a',
      'test',
      'import-smoke',
      'verify:clean-build',
    ]);
    expect(manifest.gates.filter((gate) => gate.docker).map((gate) => gate.id)).toEqual([
      'postgres-image-lifecycle',
      'compose-pg17',
      'pgboss-spike',
      'roles-pg17',
      'migration-runner-pg17',
      'queue-audit-pg17',
      'runtime-pools-pg17',
      'gate:slice-a',
    ]);
  });

  it('writes a redacted JSON report for a single passing gate', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-gate-'));
    const reportPath = join(dir, 'gate-report.json');
    const report = await runGateVerification({
      only: 'check:roles',
      reportPath,
      silent: true,
    });
    expect(report.entries).toHaveLength(1);
    expect(report.entries[0].status).toBe('passed');
    expect(report.entries[0].skipped).toBe(false);
    expect(report.entries[0]).toMatchObject({
      id: 'check:roles',
      command: process.execPath,
    });
    expect(report.failedGate).toBeNull();
    const written = JSON.parse(await readFile(reportPath, 'utf8'));
    expect(JSON.stringify(written)).not.toMatch(/postgres:\/\/(?!REDACTED)/);
  });
});

describe('gate mutations fail closed', () => {
  it('format:check fails on prettier drift', async () => {
    const restore = await mutate('package.json', (text) => text.replace('  "name"', '"name"'));
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'format:check');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });

  it('typecheck fails on a TypeScript error', async () => {
    const restore = await mutate(
      'packages/db-core/src/index.ts',
      (text) => `${text}\nexport const mutationTypeError: number = 'nope';\n`,
    );
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'typecheck');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });

  it('check:roles fails when a product alias is introduced', async () => {
    const restore = await mutate(
      'packages/db-core/src/index.ts',
      (text) => `${text}\nexport const forbiddenAlias = 'agentdb_deploy';\n`,
    );
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'check:roles');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });

  it('check:scope fails on a retired /query route', async () => {
    const restore = await mutate(
      'packages/db-core/src/index.ts',
      (text) => `${text}\nexport const retired = '/query';\n`,
    );
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'check:scope');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });

  it('test fails when a workspace test assertion is inverted', { timeout: 30_000 }, async () => {
    const restore = await mutate('tests/workspace/pristine-gates.test.ts', (text) =>
      text.replace(
        'expect(EXACT_ROLE_NAMES).toHaveLength(10)',
        'expect(EXACT_ROLE_NAMES).toHaveLength(0)',
      ),
    );
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'test');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });

  it('compose-pg17 fails when the Docker executable is missing', async () => {
    const gate = loadGateManifest().gates.find((item) => item.id === 'compose-pg17');
    const entry = await runGate(gate, {
      ...process.env,
      AGENTDB_DOCKER_BIN: join(repoRoot, 'definitely-missing-docker'),
    });
    expect(entry.status).toBe('failed');
  });

  it('pg-boss boundary fails when a semantic export is added', async () => {
    const restore = await mutate(
      'packages/queue-boundary/src/index.ts',
      (text) => `${text}\nexport function send(): void {}\n`,
    );
    try {
      const gate = loadGateManifest().gates.find((item) => item.id === 'check:scope');
      const entry = await runGate(gate);
      expect(entry.status).toBe('failed');
    } finally {
      await restore();
    }
  });
});
