import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PREFLIGHT_ERROR,
  composeConfig,
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  preflightDocker,
} from '../../scripts/compose.mjs';
import { checkToolchainVersions } from '../../scripts/check-toolchain-versions.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const scratch = new Set<string>();

afterEach(async () => {
  for (const dir of scratch) {
    await rm(dir, { recursive: true, force: true });
  }
  scratch.clear();
});

describe('compose profile contract', () => {
  it('pins official PostgreSQL 17 by immutable digest and has no later-sprint services', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
    expect(yaml).toMatch(
      /image:\s+postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449/,
    );
    expect(yaml).toMatch(/statement_timeout=30s/);
    expect(yaml).toMatch(/idle_in_transaction_session_timeout=60s/);
    expect(yaml).toMatch(/max_connections=100/);
    expect(yaml).toMatch(/UTF8/);
    expect(yaml).not.toMatch(/^\s+(api|coordinator|migrate|migrator):/m);
    expect(yaml).not.toMatch(/agentdb_deploy|CREATE ROLE|CREATE TABLE/i);
  });

  it('keeps only placeholders in .env.example', async () => {
    const example = await readFile(paths.envExample, 'utf8');
    expect(example).toMatch(/POSTGRES_PASSWORD=replace-me-local-only/);
    expect(example).not.toMatch(/sk-|BEGIN (RSA |OPENSSH )?PRIVATE KEY/);
    expect(example).not.toMatch(/password=[^r].+/i);
  });
});

describe('docker preflight', () => {
  it('fails explicitly when Docker is missing instead of skipping', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-nodocker-'));
    scratch.add(dir);
    const missing = join(dir, process.platform === 'win32' ? 'no-docker.exe' : 'no-docker');
    await writeFile(missing, '');
    await expect(
      preflightDocker({
        ...process.env,
        AGENTDB_DOCKER_BIN: join(dir, 'definitely-missing-docker'),
      }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });
});

describe('compose lifecycle', () => {
  it('validates, reaches healthy PostgreSQL 17, queries settings, and resets the named volume', async () => {
    await composeReset({ paths }).catch(() => undefined);
    try {
      const rendered = await composeConfig({ paths });
      expect(rendered.stdout).toMatch(
        /postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449/,
      );
      await composeUp({ paths });
      await expect(
        checkToolchainVersions({
          nodeVersion: '22.0.0',
          paths,
          env: { ...process.env, AGENTDB_CHECK_LIVE_POSTGRES: '1' },
        }),
      ).resolves.toEqual({
        nodeMajor: 22,
        postgresMajor: 17,
      });
      const version = await composeQuery('SHOW server_version;', { paths });
      expect(version.stdout).toMatch(/\b17\./);
      const encoding = await composeQuery('SHOW server_encoding;', { paths });
      expect(encoding.stdout).toMatch(/UTF8/);
      const timeout = await composeQuery('SHOW statement_timeout;', { paths });
      expect(timeout.stdout).toMatch(/30s/);
      const idle = await composeQuery('SHOW idle_in_transaction_session_timeout;', { paths });
      expect(idle.stdout).toMatch(/1min/);
      const max = await composeQuery('SHOW max_connections;', { paths });
      expect(max.stdout).toMatch(/100/);
    } finally {
      await composeReset({ paths });
    }
  }, 180_000);
});
