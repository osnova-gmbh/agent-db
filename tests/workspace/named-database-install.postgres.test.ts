import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { discoverCoreMigrations } from '@agentdb/db-core';
import pg from 'pg';
import { expect, it } from 'vitest';
import { dockerBin, preflightDocker, runCommand } from '../../scripts/compose.mjs';
import { startS3TestServer, type S3TestServer } from './s3-test-server-fixture.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const image = 'agentdb-postgres:17';
const target = 'named_agentdb';
const subprocessEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) =>
    /^(Path|SystemRoot|WINDIR|ComSpec|TEMP|TMP|PATHEXT|USERPROFILE)$/i.test(name),
  ),
);

async function startPostgres(name: string, password: string): Promise<number> {
  await preflightDocker();
  const docker = dockerBin();
  try {
    await runCommand(docker, ['image', 'inspect', image]);
  } catch {
    await runCommand(docker, ['build', '-t', image, join(root, 'infra/postgres')]);
  }
  await runCommand(
    docker,
    [
      'run',
      '--detach',
      '--name',
      name,
      '--network',
      'bridge',
      '--publish',
      '127.0.0.1::5432',
      '--env',
      'POSTGRES_PASSWORD',
      '--env',
      'POSTGRES_USER=postgres',
      '--env',
      'POSTGRES_DB=postgres',
      image,
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: password } },
  );
  const { stdout } = await runCommand(docker, ['port', name, '5432/tcp']);
  const port = Number(/^127\.0\.0\.1:(\d+)$/m.exec(stdout.trim())?.[1]);
  if (!Number.isSafeInteger(port) || port <= 0) throw new Error('PostgreSQL port unavailable');
  return port;
}

async function waitForPostgres(config: pg.ClientConfig): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const client = new pg.Client({ ...config, connectionTimeoutMillis: 1_000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt === 39) throw error;
    } finally {
      await client.end();
    }
    await delay(500);
  }
}

function migrate(env: NodeJS.ProcessEnv): Promise<{ stdout: string }> {
  return runCommand(
    process.execPath,
    [
      '--env-file',
      join(root, 'infra/compose/.env.standalone.example'),
      join(root, 'services/agentdb/dist/bin.js'),
      'migrate',
    ],
    { cwd: root, env, timeoutMs: 90_000 },
  );
}

async function catalogue(admin: pg.Pool): Promise<{
  databases: string[];
  roles: string[];
}> {
  const databases = await admin.query<{ datname: string }>(
    'SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY datname',
  );
  const roles = await admin.query<{ rolname: string }>(
    "SELECT rolname FROM pg_roles WHERE starts_with(rolname, 'agentdb_') ORDER BY rolname",
  );
  return {
    databases: databases.rows.map(({ datname }) => datname),
    roles: roles.rows.map(({ rolname }) => rolname),
  };
}

async function assertInstalled(admin: pg.ClientConfig): Promise<void> {
  const client = new pg.Client({ ...admin, database: target });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT current_database() AS name,
              current_setting('search_path') AS search_path,
              to_regclass('core.component_versions') IS NOT NULL AS core_installed,
              to_regclass('pgboss.job') IS NOT NULL AS queue_installed,
              has_database_privilege('agentdb_api', current_database(), 'CONNECT') AS core_connect,
              has_database_privilege('agentdb_queue_api', current_database(), 'CONNECT') AS queue_connect,
              has_schema_privilege('agentdb_queue_api', 'pgboss', 'USAGE') AS queue_usage,
              has_table_privilege('agentdb_queue_api', 'pgboss.job', 'SELECT') AS queue_read`,
    );
    expect(rows).toEqual([
      {
        name: target,
        search_path: 'pg_catalog',
        core_installed: true,
        queue_installed: true,
        core_connect: true,
        queue_connect: true,
        queue_usage: true,
        queue_read: true,
      },
    ]);
    const applied = await client.query<{ sequence: number; digest: string }>(
      'SELECT sequence, digest FROM core.schema_migrations ORDER BY sequence',
    );
    expect(applied.rows).toEqual(
      discoverCoreMigrations(root).map(({ sequence, digest }) => ({ sequence, digest })),
    );
  } finally {
    await client.end();
  }
}

it('checks names before writes and installs the selected AgentDB database', async () => {
  const container = `agentdb-named-install-${randomUUID()}`;
  const password = randomUUID();
  let admin: pg.Pool | undefined;
  let s3: S3TestServer | undefined;
  let artifactRoot: string | undefined;
  try {
    const port = await startPostgres(container, password);
    const connection = {
      host: '127.0.0.1',
      port,
      user: 'postgres',
      password,
      database: 'postgres',
    };
    await waitForPostgres(connection);
    admin = new pg.Pool(connection);
    await admin.query('CREATE DATABASE "NAMED_AGENTDB_ARCHIVE"');
    await admin.query('CREATE DATABASE named_agent');
    await admin.query('CREATE DATABASE already_taken');
    const before = await catalogue(admin);
    expect(before.roles).toEqual([]);

    // The standalone example names no artifact backend; checks before the install use a
    // temporary filesystem root and the confirmed install uses the S3 test server.
    artifactRoot = await mkdtemp(join(tmpdir(), 'agentdb-named-install-'));
    const env = {
      ...subprocessEnv,
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: artifactRoot,
      AGENTDB_PG_HOST: connection.host,
      POSTGRES_HOST_PORT: String(port),
      POSTGRES_USER: connection.user,
      POSTGRES_PASSWORD: password,
      POSTGRES_DB: target,
      AGENTDB_DATABASE_SETUP: 'check',
      AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'false',
    };
    const preview = await migrate(env);
    const matches = JSON.parse(preview.stdout) as {
      database: string;
      exact: boolean;
      similar: string[];
    };
    expect({ ...matches, similar: matches.similar.toSorted() }).toEqual({
      database: target,
      exact: false,
      similar: ['NAMED_AGENTDB_ARCHIVE', 'named_agent'],
    });
    const exact = await migrate({ ...env, POSTGRES_DB: 'already_taken' });
    expect(JSON.parse(exact.stdout)).toEqual({
      database: 'already_taken',
      exact: true,
      similar: [],
    });

    const manage = { ...env, AGENTDB_DATABASE_SETUP: 'manage' };
    await expect(migrate({ ...manage, POSTGRES_DB: 'postgres' })).rejects.toThrow(
      /non-system name/,
    );
    await expect(migrate(manage)).rejects.toThrow(/NAMED_AGENTDB_ARCHIVE/);
    await expect(
      migrate({
        ...manage,
        POSTGRES_DB: 'already_taken',
        AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'true',
      }),
    ).rejects.toThrow(/already_taken/);
    expect(await catalogue(admin)).toEqual(before);

    s3 = await startS3TestServer();
    const confirmed = {
      ...manage,
      AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'true',
      AGENTDB_ARTIFACT_STORE: 's3',
      AGENTDB_OBJECT_STORE_ENDPOINT: s3.config.endpoint,
      AGENTDB_OBJECT_STORE_BUCKET: `${s3.config.bucket}-install`,
      AGENTDB_OBJECT_STORE_REGION: s3.config.region,
      AGENTDB_OBJECT_STORE_ACCESS_KEY: s3.config.accessKeyId,
      AGENTDB_OBJECT_STORE_SECRET_KEY: s3.config.secretAccessKey,
    };
    await expect(migrate(confirmed)).resolves.toMatchObject({
      stdout: expect.stringMatching(/migrate ok/),
    });
    await assertInstalled(connection);

    const installed = await catalogue(admin);
    expect(installed.databases.toSorted()).toEqual([...before.databases, target].toSorted());
    expect(installed.roles).toContain('agentdb_api');
    await expect(
      migrate({ ...confirmed, AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'false' }),
    ).resolves.toMatchObject({ stdout: expect.stringMatching(/migrate ok/) });
    await admin.query(`COMMENT ON DATABASE ${target} IS NULL`);
    await expect(migrate(confirmed)).resolves.toMatchObject({
      stdout: expect.stringMatching(/migrate ok/),
    });
    await expect(migrate({ ...confirmed, POSTGRES_DB: 'second_install' })).rejects.toThrow(
      /roles/i,
    );
    expect(await catalogue(admin)).toEqual(installed);
  } finally {
    const cleanup = await Promise.allSettled([
      admin?.end(),
      s3?.cleanup(),
      artifactRoot ? rm(artifactRoot, { recursive: true, force: true }) : undefined,
      runCommand(dockerBin(), ['rm', '-f', '-v', container]).catch((error: unknown) => {
        if (!(error instanceof Error) || !/No such container/i.test(error.message)) throw error;
      }),
    ]);
    const failure = cleanup.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
}, 180_000);
