import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dockerBin, preflightDocker, runCommand } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const context = fileURLToPath(new URL('../../infra/postgres', import.meta.url));
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const image = `agentdb-postgres-contract:${suffix}`;
const containers = [`agentdb-postgres-${suffix}-one`, `agentdb-postgres-${suffix}-two`];
const volumes = [`agentdb-postgres-${suffix}-one`, `agentdb-postgres-${suffix}-two`];
const docker = dockerBin();

async function dockerCommand(args: string[], timeoutMs = 180_000) {
  return runCommand(docker, args, { cwd: repoRoot, timeoutMs });
}

async function waitForHealthy(container: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await dockerCommand(
        ['exec', container, 'pg_isready', '-U', 'postgres', '-d', 'postgres'],
        5_000,
      );
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  throw new Error(`PostgreSQL container ${container} did not become healthy`);
}

async function startFresh(container: string, volume: string): Promise<void> {
  await dockerCommand(['volume', 'create', volume]);
  await dockerCommand([
    'run',
    '--detach',
    '--name',
    container,
    '--mount',
    `type=volume,source=${volume},target=/var/lib/postgresql/data`,
    '--env',
    'POSTGRES_PASSWORD=contract-only-password',
    image,
  ]);
  await waitForHealthy(container);
}

async function query(container: string, sql: string): Promise<string> {
  const result = await dockerCommand([
    'exec',
    container,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-At',
    '-c',
    sql,
  ]);
  return result.stdout.trim();
}

async function expectEmptyAgentDbState(container: string): Promise<void> {
  expect(
    await query(
      container,
      "SELECT count(*) FROM pg_namespace WHERE nspname = 'core' OR nspname LIKE 'agentdb\\_%' ESCAPE '\\';",
    ),
  ).toBe('0');
  expect(
    await query(
      container,
      "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'agentdb\\_%' ESCAPE '\\';",
    ),
  ).toBe('0');
  expect(
    await query(
      container,
      "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema');",
    ),
  ).toBe('0');
  expect(await query(container, "SELECT to_regclass('core.schema_migrations') IS NULL;")).toBe('t');
}

beforeAll(async () => {
  await preflightDocker();
  await dockerCommand(['build', '--tag', image, context]);
}, 240_000);

afterAll(async () => {
  await Promise.all(
    containers.map((container) =>
      dockerCommand(['rm', '--force', container], 30_000).catch(() => undefined),
    ),
  );
  await Promise.all(
    volumes.map((volume) =>
      dockerCommand(['volume', 'rm', '--force', volume], 30_000).catch(() => undefined),
    ),
  );
  await dockerCommand(['image', 'rm', '--force', image], 30_000).catch(() => undefined);
});

describe('PostgreSQL image lifecycle', () => {
  it('contains no cluster or automatic initialization files', async () => {
    const version = await dockerCommand([
      'run',
      '--rm',
      '--entrypoint',
      'postgres',
      image,
      '--version',
    ]);
    expect(version.stdout).toMatch(/postgres \(PostgreSQL\) 17\./);

    const files = await dockerCommand([
      'run',
      '--rm',
      '--entrypoint',
      'sh',
      image,
      '-ec',
      'find "$PGDATA" /docker-entrypoint-initdb.d -type f -print 2>/dev/null || true',
    ]);
    expect(files.stdout.trim()).toBe('');
  });

  it('initializes on an external volume and accepts an external migration', async () => {
    await startFresh(containers[0], volumes[0]);
    await expectEmptyAgentDbState(containers[0]);

    await query(
      containers[0],
      'CREATE SCHEMA agentdb_smoke; CREATE TABLE agentdb_smoke.migration_probe (value integer PRIMARY KEY); INSERT INTO agentdb_smoke.migration_probe VALUES (17);',
    );
    expect(await query(containers[0], 'SELECT value FROM agentdb_smoke.migration_probe;')).toBe(
      '17',
    );
  });

  it('starts empty again with a second new external volume', async () => {
    await startFresh(containers[1], volumes[1]);
    await expectEmptyAgentDbState(containers[1]);
    expect(
      await query(containers[1], "SELECT to_regclass('agentdb_smoke.migration_probe') IS NULL;"),
    ).toBe('t');
  });
});
