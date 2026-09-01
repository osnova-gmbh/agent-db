import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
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
  runCommand,
} from '../../scripts/compose.mjs';
import {
  checkToolchainVersions,
  EXPECTED_POSTGRES_IMAGE,
  validatePostgresImageContext,
} from '../../scripts/check-toolchain-versions.mjs';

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
  it('builds the repository image and has no later-sprint services', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
    expect(validatePostgresImageContext(repoRoot)).toBe(EXPECTED_POSTGRES_IMAGE);
    expect(yaml).toMatch(/image:\s+agentdb-postgres:17/);
    expect(yaml).toMatch(/context:\s+\.\.\/postgres/);
    expect(yaml).toMatch(/agentdb_pg_data:\/var\/lib\/postgresql\/data/);
    expect(yaml).toMatch(/statement_timeout=30s/);
    expect(yaml).toMatch(/idle_in_transaction_session_timeout=60s/);
    expect(yaml).toMatch(/max_connections=100/);
    expect(yaml).toMatch(/UTF8/);
    expect(yaml).not.toMatch(/^\s+(api|coordinator|migrate|migrator):/m);
    expect(yaml).not.toMatch(/agentdb_deploy|CREATE ROLE|CREATE TABLE/i);
  });

  it.each([
    ['cluster data', 'base/1/PG_VERSION', '17'],
    ['automatic initialization SQL', 'docker-entrypoint-initdb.d/001-agentdb.sql', 'SELECT 1;'],
  ])('rejects image contexts containing %s', async (_label, relative, contents) => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-image-context-'));
    scratch.add(dir);
    const context = join(dir, 'infra', 'postgres');
    await mkdir(join(context, relative, '..'), { recursive: true });
    await writeFile(join(context, 'Dockerfile'), `FROM ${EXPECTED_POSTGRES_IMAGE}\n`);
    await writeFile(join(context, '.dockerignore'), '*\n!Dockerfile\n!.dockerignore\n');
    await writeFile(join(context, relative), contents);
    expect(() => validatePostgresImageContext(dir)).toThrow('forbidden image payloads');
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
      expect(rendered.stdout).toMatch(/image:\s+agentdb-postgres:17/);
      expect(rendered.stdout).toMatch(/context:\s+.*infra\/postgres/);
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

describe('stateless PostgreSQL image', () => {
  it('starts empty, accepts an external migration, and isolates a second volume', async () => {
    const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
    const image = `agentdb-postgres-a006:${suffix}`;
    const containers = [`agentdb-a006-one-${suffix}`, `agentdb-a006-two-${suffix}`];
    const volumes = [`agentdb-a006-one-${suffix}`, `agentdb-a006-two-${suffix}`];
    const docker = process.env.AGENTDB_DOCKER_BIN || 'docker';
    const run = (args: string[], timeoutMs = 180_000) =>
      runCommand(docker, args, { cwd: repoRoot, timeoutMs });
    const psql = (container: string, sql: string) =>
      run([
        'exec',
        container,
        'psql',
        '-U',
        'a006_user',
        '-d',
        'a006_db',
        '-At',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        sql,
      ]);
    const start = (container: string, volume: string) =>
      run([
        'run',
        '-d',
        '--name',
        container,
        '-e',
        'POSTGRES_USER=a006_user',
        '-e',
        'POSTGRES_PASSWORD=a006_password',
        '-e',
        'POSTGRES_DB=a006_db',
        '-v',
        `${volume}:/var/lib/postgresql/data`,
        image,
      ]);
    const waitHealthy = async (container: string) => {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        try {
          await run(['exec', container, 'pg_isready', '-U', 'a006_user', '-d', 'a006_db'], 5_000);
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 1_000));
        }
      }
      throw new Error(`${container} did not become ready`);
    };

    await preflightDocker();
    try {
      await run(['build', '--tag', image, join(repoRoot, 'infra', 'postgres')]);
      const version = await run(['run', '--rm', '--entrypoint', 'postgres', image, '--version']);
      expect(version.stdout).toMatch(/postgres \(PostgreSQL\) 17\./);
      const contents = await run([
        'run',
        '--rm',
        '--entrypoint',
        'sh',
        image,
        '-ec',
        'test -z "$(find /var/lib/postgresql/data -mindepth 1 -print -quit)"; test -z "$(find /docker-entrypoint-initdb.d -mindepth 1 -print -quit)"',
      ]);
      expect(contents.stdout).toBe('');

      await Promise.all(volumes.map((volume) => run(['volume', 'create', volume])));
      await start(containers[0], volumes[0]);
      await waitHealthy(containers[0]);
      const empty = await psql(
        containers[0],
        "SELECT (SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public') AND nspname NOT LIKE 'pg_toast%') || ',' || (SELECT count(*) FROM pg_tables WHERE schemaname='public') || ',' || (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'agentdb%');",
      );
      expect(empty.stdout.trim()).toBe('0,0,0');
      await psql(
        containers[0],
        'CREATE TABLE public.a006_external_migration (id integer PRIMARY KEY); INSERT INTO public.a006_external_migration VALUES (1);',
      );
      expect(
        (await psql(containers[0], 'SELECT id FROM public.a006_external_migration;')).stdout.trim(),
      ).toBe('1');

      await start(containers[1], volumes[1]);
      await waitHealthy(containers[1]);
      expect(
        (
          await psql(containers[1], "SELECT to_regclass('public.a006_external_migration') IS NULL;")
        ).stdout.trim(),
      ).toBe('t');
    } finally {
      await Promise.all(
        containers.map((container) => run(['rm', '-f', '-v', container]).catch(() => undefined)),
      );
      await Promise.all(
        volumes.map((volume) => run(['volume', 'rm', '-f', volume]).catch(() => undefined)),
      );
      await run(['image', 'rm', '-f', image]).catch(() => undefined);
    }
  }, 240_000);
});
