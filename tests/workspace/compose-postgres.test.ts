import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PREFLIGHT_ERROR,
  composeBuild,
  composeConfig,
  composeImageId,
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  preflightDocker,
  runPostgresImage,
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
  it('builds the repository image from the pinned PostgreSQL 17 digest', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
    const dockerfile = await readFile(join(repoRoot, 'infra/postgres/Dockerfile'), 'utf8');
    const dockerignore = await readFile(join(repoRoot, 'infra/postgres/.dockerignore'), 'utf8');
    expect(yaml).toMatch(/build:\s+context:\s+\.\.\/postgres\s+dockerfile:\s+Dockerfile/);
    expect(yaml).toMatch(/image:\s+agentdb-postgres:17/);
    expect(dockerfile).toMatch(
      /^FROM postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449/m,
    );
    expect(dockerfile).not.toMatch(/\b(COPY|ADD)\b|docker-entrypoint-initdb\.d/i);
    expect(dockerignore).toBe('**\n!Dockerfile\n!.dockerignore\n');
    expect(yaml).toMatch(/statement_timeout=30s/);
    expect(yaml).toMatch(/idle_in_transaction_session_timeout=60s/);
    expect(yaml).toMatch(/max_connections=100/);
    expect(yaml).toMatch(/UTF8/);
    expect(yaml).not.toMatch(/^\s+(api|coordinator|migrate|migrator):/m);
    expect(yaml).not.toMatch(/agentdb_deploy|CREATE ROLE|CREATE TABLE/i);
    expect(yaml).toMatch(/agentdb_pg_data:\/var\/lib\/postgresql\/data/);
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
  it('inspects an empty image, applies external SQL, and isolates fresh volumes', async () => {
    await composeReset({ paths }).catch(() => undefined);
    try {
      const rendered = await composeConfig({ paths });
      expect(rendered.stdout).toMatch(/image:\s+agentdb-postgres:17/);
      expect(rendered.stdout).toMatch(/context:\s+.*infra\/postgres/);
      await composeBuild({ paths });
      const imageId = await composeImageId({ paths });
      const inspection = await runPostgresImage(
        [
          '-ceu',
          'test ! -e /var/lib/postgresql/data/PG_VERSION; test -z "$(find /docker-entrypoint-initdb.d -mindepth 1 -print -quit 2>/dev/null)"',
        ],
        { paths, imageId },
      );
      expect(inspection.stdout).toBe('');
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

      const initialObjects = await composeQuery(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema');",
        { paths },
      );
      expect(initialObjects.stdout).toMatch(/\n\s*0\s*\n/);
      const applicationSchemas = await composeQuery(
        "SELECT count(*) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('information_schema','public');",
        { paths },
      );
      expect(applicationSchemas.stdout).toMatch(/\n\s*0\s*\n/);
      const extraRoles = await composeQuery(
        "SELECT count(*) FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> current_user;",
        { paths },
      );
      expect(extraRoles.stdout).toMatch(/\n\s*0\s*\n/);

      await composeQuery(
        'CREATE TABLE public.a006_external_sql (id integer PRIMARY KEY); INSERT INTO public.a006_external_sql VALUES (17);',
        { paths },
      );
      const applied = await composeQuery('SELECT id FROM public.a006_external_sql;', { paths });
      expect(applied.stdout).toMatch(/\n\s*17\s*\n/);

      await composeReset({ paths });
      await composeUp({ paths });
      const isolated = await composeQuery(
        "SELECT to_regclass('public.a006_external_sql') IS NULL AS isolated;",
        { paths },
      );
      expect(isolated.stdout).toMatch(/\n\s*t\s*\n/);
    } finally {
      await composeReset({ paths });
    }
  }, 300_000);
});
