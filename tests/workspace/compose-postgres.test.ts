import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  dockerBin,
  preflightDocker,
  runCommand,
} from '../../scripts/compose.mjs';
import { checkToolchainVersions } from '../../scripts/check-toolchain-versions.mjs';
import {
  POSTGRES_IMAGE_DIGEST,
  postgresImageContext,
  validatePostgresImageContext,
} from '../../scripts/validate-postgres-image-context.mjs';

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
  it('builds the repository-owned image and retains the runtime data volume', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
    expect(yaml).toMatch(/build:\s*\n\s+context: \.\.\/postgres\s*\n\s+dockerfile: Dockerfile/);
    expect(yaml).toMatch(/image:\s+agentdb-postgres:17/);
    expect(yaml).toMatch(/agentdb_pg_data:\/var\/lib\/postgresql\/data/);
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

describe('PostgreSQL image context', () => {
  it('pins the approved base digest and contains only inert build metadata', async () => {
    await expect(validatePostgresImageContext()).resolves.toMatchObject({
      context: postgresImageContext,
      files: expect.arrayContaining(['Dockerfile', '.dockerignore']),
    });
    const dockerfile = await readFile(join(postgresImageContext, 'Dockerfile'), 'utf8');
    expect(dockerfile.trim()).toBe(`FROM postgres@${POSTGRES_IMAGE_DIGEST}`);
  });

  it.each([
    ['cluster files', 'data/PG_VERSION', '17'],
    ['automatic initialization SQL', 'docker-entrypoint-initdb.d/001-init.sql', 'SELECT 1;'],
  ])('rejects %s in mutation fixtures', async (_label, relativePath, contents) => {
    const context = await mkdtemp(join(tmpdir(), 'agentdb-postgres-context-'));
    scratch.add(context);
    await writeFile(join(context, 'Dockerfile'), `FROM postgres@${POSTGRES_IMAGE_DIGEST}\n`);
    await writeFile(join(context, '.dockerignore'), '*\n!Dockerfile\n!.dockerignore\n');
    await mkdir(join(context, relativePath, '..'), { recursive: true });
    await writeFile(join(context, relativePath), contents);
    await expect(validatePostgresImageContext(context)).rejects.toThrow(relativePath);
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
  it('builds an empty PostgreSQL 17 image and isolates externally applied SQL by volume', async () => {
    await composeReset({ paths }).catch(() => undefined);
    try {
      const rendered = await composeConfig({ paths });
      expect(rendered.stdout).toMatch(/image:\s+agentdb-postgres:17/);
      expect(rendered.stdout).toMatch(/context:\s+.*infra\/postgres/);
      await composeUp({ paths });
      const imageVersion = await runCommand(
        dockerBin(),
        ['run', '--rm', '--entrypoint', 'postgres', 'agentdb-postgres:17', '--version'],
        { timeoutMs: 30_000 },
      );
      expect(imageVersion.stdout).toMatch(/postgres \(PostgreSQL\) 17\./);
      await expect(
        runCommand(
          dockerBin(),
          [
            'run',
            '--rm',
            '--entrypoint',
            'sh',
            'agentdb-postgres:17',
            '-ceu',
            'test ! -e /var/lib/postgresql/data/PG_VERSION; test -z "$(find /docker-entrypoint-initdb.d -type f -print -quit)"',
          ],
          { timeoutMs: 30_000 },
        ),
      ).resolves.toBeDefined();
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
      const databases = await composeQuery(
        "SELECT string_agg(datname, ',' ORDER BY datname) FROM pg_database;",
        { paths },
      );
      expect(databases.stdout).toMatch(/agentdb,postgres,template0,template1/);
      const roles = await composeQuery(
        "SELECT string_agg(rolname, ',' ORDER BY rolname) FROM pg_roles WHERE rolname !~ '^pg_';",
        { paths },
      );
      expect(roles.stdout).toMatch(/agentdb_local/);
      expect(roles.stdout).not.toMatch(/agentdb_(deploy|owner|runtime)/);
      const schemas = await composeQuery(
        "SELECT string_agg(nspname, ',' ORDER BY nspname) FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema';",
        { paths },
      );
      expect(schemas.stdout).toMatch(/\bpublic\b/);
      expect(schemas.stdout).not.toMatch(/agentdb|migration/i);
      const applicationTables = await composeQuery(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema');",
        { paths },
      );
      expect(applicationTables.stdout).toMatch(/\b0\b/);

      await composeQuery(
        'CREATE TABLE public.a006_external_smoke (id integer PRIMARY KEY); INSERT INTO public.a006_external_smoke VALUES (17);',
        { paths },
      );
      const smoke = await composeQuery('SELECT id FROM public.a006_external_smoke;', { paths });
      expect(smoke.stdout).toMatch(/\b17\b/);
    } finally {
      await composeReset({ paths });
    }

    try {
      await composeUp({ paths });
      const isolated = await composeQuery("SELECT to_regclass('public.a006_external_smoke');", {
        paths,
      });
      expect(isolated.stdout).not.toMatch(/a006_external_smoke/);
    } finally {
      await composeReset({ paths });
    }
  }, 180_000);
});
