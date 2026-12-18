import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertToolchainVersions } from '../../scripts/check-toolchain-versions.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

function runChecker(env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, 'scripts', 'check-toolchain-versions.mjs')], {
      cwd: root,
      env: { ...process.env, ...env },
      shell: false,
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

describe('toolchain version checker', () => {
  it('accepts Node.js 24 and PostgreSQL 17', () => {
    expect(assertToolchainVersions({ nodeVersion: '24.23.0', postgresVersion: '17.6' })).toEqual({
      nodeMajor: 24,
      postgresMajor: 17,
    });
  });

  it('rejects an incompatible Node.js major', () => {
    expect(() =>
      assertToolchainVersions({ nodeVersion: '23.0.0', postgresVersion: '17.6' }),
    ).toThrow('Node.js major 23 is unsupported; expected major 24.');
  });

  it('rejects a Node.js 24 release without ML-DSA in node:crypto', () => {
    expect(() =>
      assertToolchainVersions({ nodeVersion: 'v24.5.0', postgresVersion: '17.6' }),
    ).toThrow('Node.js v24.5.0 is unsupported; ML-DSA needs 24.6.0 or later.');
  });

  it('rejects an incompatible PostgreSQL major', () => {
    expect(() =>
      assertToolchainVersions({ nodeVersion: '24.23.0', postgresVersion: '16.10' }),
    ).toThrow('PostgreSQL major 16 is unsupported; expected major 17.');
  });

  it('CLI fails closed on incompatible majors without requiring Docker', async () => {
    const node = await runChecker({
      AGENTDB_CHECK_NODE_VERSION: '23.0.0',
      AGENTDB_CHECK_POSTGRES_VERSION: '17.6',
    });
    expect(node.code).toBe(1);
    expect(node.stderr).toContain('Node.js major 23 is unsupported; expected major 24.');

    const postgres = await runChecker({
      AGENTDB_CHECK_NODE_VERSION: '24.23.0',
      AGENTDB_CHECK_POSTGRES_VERSION: '16.10',
    });
    expect(postgres.code).toBe(1);
    expect(postgres.stderr).toContain('PostgreSQL major 16 is unsupported; expected major 17.');
  });

  it('CLI accepts the pinned majors', async () => {
    const ok = await runChecker({
      AGENTDB_CHECK_NODE_VERSION: '24.23.0',
      AGENTDB_CHECK_POSTGRES_VERSION: '17.6',
    });
    expect(ok.code).toBe(0);
    expect(ok.stdout).toContain('toolchain versions ok: Node.js 24, PostgreSQL 17');
  });
});

describe('local and CI version contract', () => {
  it('pins Node.js 24, preserves the PostgreSQL digest, and uses it in every CI suite', async () => {
    const [nvmrc, manifestText, compose, workflow] = await Promise.all([
      readFile(join(root, '.nvmrc'), 'utf8'),
      readFile(join(root, 'package.json'), 'utf8'),
      readFile(join(root, 'infra', 'compose', 'compose.yaml'), 'utf8'),
      readFile(join(root, '.github', 'workflows', 'ci.yml'), 'utf8'),
    ]);
    const manifest = JSON.parse(manifestText) as {
      engines: { node: string };
      packageManager: string;
      scripts: Record<string, string>;
    };

    expect(nvmrc.trim()).toBe('24');
    expect(manifest.engines.node).toBe('>=24.6 <25');
    expect(manifest.packageManager).toBe('pnpm@10.28.0');
    expect(manifest.scripts['check:versions']).toBe('node scripts/check-toolchain-versions.mjs');
    expect(compose).toContain(
      'postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49',
    );
    expect(workflow).toMatch(/node-version: ['"]24\.23\.0['"]/);
    expect(workflow).toContain('pnpm check:versions');
    expect(workflow.match(/node-version: ['"]24\.23\.0['"]/g)).toHaveLength(8);
    expect(workflow.match(/version: 10\.28\.0/g)).toHaveLength(7);
    expect(workflow.match(/pnpm install --frozen-lockfile/g)).toHaveLength(7);
  });
});
