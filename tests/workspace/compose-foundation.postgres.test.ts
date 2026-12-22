import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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
  fixtureEnvironment,
  preflightDocker,
  runCommand,
} from '../../scripts/compose.mjs';
import { composeEnvironment, envExample } from '../../scripts/agentdb.mjs';
import { checkToolchainVersions } from '../../scripts/check-toolchain-versions.mjs';
import { createProofContext } from '../../scripts/pgboss-proof/fixture.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const imageDir = join(repoRoot, 'infra', 'postgres');
const externalSqlFixture = join(
  repoRoot,
  'tests',
  'workspace',
  'fixtures',
  'compose-postgres-external.sql',
);
const scratch = new Set<string>();

afterEach(async () => {
  for (const dir of scratch) {
    await rm(dir, { recursive: true, force: true });
  }
  scratch.clear();
});

describe('compose profile contract', () => {
  it('builds the repository image with only foundation services', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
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

  it('pins a deny-by-default post-quantum PostgreSQL 17 build context', async () => {
    const dockerfile = await readFile(join(imageDir, 'Dockerfile'), 'utf8');
    const dockerignore = await readFile(join(imageDir, '.dockerignore'), 'utf8');
    const pinnedBase =
      'postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49';
    expect(dockerfile).toMatch(new RegExp(`^FROM ${pinnedBase} AS build$`, 'm'));
    expect(dockerfile).toMatch(new RegExp(`^FROM ${pinnedBase}$`, 'm'));
    expect(dockerfile).toMatch(/^COPY pq-groups\.patch \/src\/pq-groups\.patch$/m);
    expect(dockerfile).toMatch(
      /^COPY --chmod=0644 postgresql-pq\.conf pg_hba-pq\.conf \/etc\/postgresql\/$/m,
    );
    expect(dockerfile).not.toMatch(/AgentDb|CREATE\s+(?:ROLE|TABLE)|BEGIN .*PRIVATE KEY/i);
    expect(dockerignore).toMatch(/^\*\*$/m);
    expect(dockerignore).toMatch(/^!Dockerfile$/m);
    expect(dockerignore).toMatch(/^!pq-groups\.patch$/m);
    expect(dockerignore).toMatch(/^!postgresql-pq\.conf$/m);
    expect(dockerignore).toMatch(/^!pg_hba-pq\.conf$/m);

    const entries = await readdir(imageDir);
    expect(entries.sort()).toEqual([
      '.dockerignore',
      'Dockerfile',
      'pg_hba-pq.conf',
      'postgresql-pq.conf',
      'pq-groups.patch',
    ]);
  });

  it('keeps only placeholders in .env.example', async () => {
    const example = await readFile(paths.envExample, 'utf8');
    expect(example).toMatch(/POSTGRES_PASSWORD=replace-me-local-only/);
    expect(example).not.toMatch(/sk-|BEGIN (RSA |OPENSSH )?PRIVATE KEY/);
    expect(example).not.toMatch(/password=[^r].+/i);
  });
});

describe('local Compose listener boundaries', () => {
  // Each profile renders with the names its launcher derives from the naming module.
  const spike = { ...paths, envFile: join(repoRoot, 'infra/compose/.env.spike') };
  const profiles = [
    ['foundation', '.env.example', ['compose.yaml'], () => fixtureEnvironment(process.env, paths)],
    ['spike', '.env.spike', ['compose.spike.yaml'], () => fixtureEnvironment(process.env, spike)],
    [
      'standalone',
      'agentdb.env.example',
      ['standalone.yaml'],
      () => composeEnvironment({}, envExample),
    ],
  ] as const;

  for (const [name, environment, files, launcherEnv] of profiles) {
    it(`publishes every ${name} listener only on loopback`, async () => {
      const rendered = await runCommand(
        'docker',
        [
          'compose',
          '--env-file',
          `infra/compose/${environment}`,
          ...files.flatMap((file) => ['-f', `infra/compose/${file}`]),
          'config',
          '--format',
          'json',
        ],
        { cwd: repoRoot, env: { ...process.env, ...launcherEnv() } },
      );
      const config = JSON.parse(rendered.stdout) as {
        services: Record<string, { ports?: Array<{ host_ip?: string }> }>;
      };
      const published = Object.values(config.services).flatMap((service) => service.ports ?? []);
      expect(published.length).toBeGreaterThan(0);
      for (const port of published) expect(port.host_ip).toBe('127.0.0.1');
    });

    it(`stops the ${name} profile with an error when started without its launcher`, async () => {
      const bare = Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !/^(AGENTDB_|POSTGRES_|COMPOSE_)/.test(key)),
      );
      await expect(
        runCommand(
          'docker',
          [
            'compose',
            '--env-file',
            `infra/compose/${environment}`,
            ...files.flatMap((file) => ['-f', `infra/compose/${file}`]),
            'config',
          ],
          { cwd: repoRoot, env: bare },
        ),
      ).rejects.toThrow(/required variable AGENTDB_[A-Z_]+ is missing a value: start/);
    });
  }

  it('keeps the generated queue fixture port numeric and its binding on loopback', async () => {
    const ctx = await createProofContext();
    try {
      const expectedPort = String(ctx.connection('agentdb_local').port);
      expect(ctx.env.POSTGRES_HOST_PORT).toBe(expectedPort);
      expect(await readFile(ctx.paths.envFile, 'utf8')).toMatch(
        new RegExp(`^POSTGRES_HOST_PORT=${expectedPort}$`, 'm'),
      );
      const rendered = await runCommand(
        'docker',
        [
          'compose',
          '--env-file',
          ctx.paths.envFile,
          '-f',
          ctx.paths.composeFile,
          'config',
          '--format',
          'json',
        ],
        { cwd: repoRoot, env: ctx.env },
      );
      const config = JSON.parse(rendered.stdout);
      expect(config.services.postgres.ports).toEqual([
        expect.objectContaining({ host_ip: '127.0.0.1', published: expectedPort, target: 5432 }),
      ]);
    } finally {
      await rm(ctx.paths.envFile);
      await rm(ctx.paths.composeFile);
    }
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
  it('inspects the image and proves external SQL stays isolated to its fresh volume', async () => {
    const suffix = `${process.pid}-${Date.now()}`;
    const firstEnv = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: `agentdb-pg17-first-${suffix}`,
      AGENTDB_PG_VOLUME: `agentdb_pg17_first_${suffix}`,
      AGENTDB_PG_NETWORK: `agentdb_pg17_first_${suffix}`,
      POSTGRES_HOST_PORT: '55522',
    };
    const secondEnv = {
      ...firstEnv,
      AGENTDB_COMPOSE_PROJECT: `agentdb-pg17-second-${suffix}`,
      AGENTDB_PG_VOLUME: `agentdb_pg17_second_${suffix}`,
      AGENTDB_PG_NETWORK: `agentdb_pg17_second_${suffix}`,
      POSTGRES_HOST_PORT: '55523',
    };
    await composeReset({ paths, env: firstEnv }).catch(() => undefined);
    await composeReset({ paths, env: secondEnv }).catch(() => undefined);
    try {
      const rendered = await composeConfig({ paths, env: firstEnv });
      expect(rendered.stdout).toMatch(/image:\s+agentdb-postgres:17/);
      expect(rendered.stdout).toMatch(/dockerfile:\s+Dockerfile/);
      expect(rendered.stdout).toMatch(/host_ip:\s+127\.0\.0\.1/);
      await composeUp({ paths, env: firstEnv });

      const image = await runCommand(
        firstEnv.AGENTDB_DOCKER_BIN || 'docker',
        [
          'compose',
          '-p',
          firstEnv.AGENTDB_COMPOSE_PROJECT,
          '--env-file',
          paths.envFile,
          '-f',
          paths.composeFile,
          'images',
          '-q',
          'postgres',
        ],
        { cwd: paths.composeDir, env: firstEnv },
      );
      const imageId = image.stdout.trim();
      expect(imageId).not.toBe('');
      const imageContents = await runCommand(
        firstEnv.AGENTDB_DOCKER_BIN || 'docker',
        [
          'run',
          '--rm',
          '--entrypoint',
          'sh',
          imageId,
          '-c',
          'test ! -e /var/lib/postgresql/data/PG_VERSION && test -z "$(find /docker-entrypoint-initdb.d -mindepth 1 -print -quit 2>/dev/null)"',
        ],
        { env: firstEnv },
      );
      expect(imageContents.code).toBe(0);

      await expect(
        checkToolchainVersions({
          nodeVersion: '24.6.0',
          paths,
          env: { ...firstEnv, AGENTDB_CHECK_LIVE_POSTGRES: '1' },
        }),
      ).resolves.toEqual({
        nodeMajor: 24,
        postgresMajor: 17,
      });
      const version = await composeQuery('SHOW server_version;', { paths, env: firstEnv });
      expect(version.stdout).toMatch(/\b17\./);
      const encoding = await composeQuery('SHOW server_encoding;', { paths, env: firstEnv });
      expect(encoding.stdout).toMatch(/UTF8/);
      const timeout = await composeQuery('SHOW statement_timeout;', { paths, env: firstEnv });
      expect(timeout.stdout).toMatch(/30s/);
      const idle = await composeQuery('SHOW idle_in_transaction_session_timeout;', {
        paths,
        env: firstEnv,
      });
      expect(idle.stdout).toMatch(/1min/);
      const max = await composeQuery('SHOW max_connections;', { paths, env: firstEnv });
      expect(max.stdout).toMatch(/100/);
      const empty = await composeQuery(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_toast' AND c.relkind IN ('r', 'p');",
        { paths, env: firstEnv },
      );
      expect(empty.stdout).toMatch(/\n\s*0\s*\n/);
      const schemas = await composeQuery(
        "SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_';",
        { paths, env: firstEnv },
      );
      expect(schemas.stdout).toMatch(/\n\s*0\s*\n/);
      const forbiddenRoles = await composeQuery(
        "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'agentdb\\_%' ESCAPE '\\' AND rolname <> current_user;",
        { paths, env: firstEnv },
      );
      expect(forbiddenRoles.stdout).toMatch(/\n\s*0\s*\n/);

      const sql = await readFile(externalSqlFixture, 'utf8');
      await composeQuery(sql, { paths, env: firstEnv });
      const applied = await composeQuery(
        'SELECT value FROM externally_applied_probe WHERE id = 1;',
        {
          paths,
          env: firstEnv,
        },
      );
      expect(applied.stdout).toMatch(/external-sql-ok/);

      await composeReset({ paths, env: firstEnv });
      await composeUp({ paths, env: secondEnv });
      const isolated = await composeQuery(
        "SELECT to_regclass('public.externally_applied_probe');",
        {
          paths,
          env: secondEnv,
        },
      );
      expect(isolated.stdout).not.toMatch(/externally_applied_probe/);
    } finally {
      await composeReset({ paths, env: firstEnv }).catch(() => undefined);
      await composeReset({ paths, env: secondEnv }).catch(() => undefined);
    }
  }, 180_000);
});
