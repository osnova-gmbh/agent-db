import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect, it } from 'vitest';
import { dockerBin, preflightDocker, runCommand } from '../../scripts/compose.mjs';
import {
  ROLE_CANARY_ENV,
  loginPasswordEnv,
  loginRoleNames,
  type ExactRoleName,
} from '../../packages/db-core/src/roles/index.ts';

// Proposal 026 Task 0c: `migrate` must never reset the password of an existing
// role. A run with different passwords fails closed and leaves the old ones working.

const root = fileURLToPath(new URL('../..', import.meta.url));
const image = 'agentdb-postgres:17';
const target = 'pwkeep_agentdb';
const subprocessEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) =>
    /^(Path|PATH|SystemRoot|WINDIR|ComSpec|TEMP|TMP|PATHEXT|USERPROFILE)$/i.test(name),
  ),
);

type PasswordSet = Record<ExactRoleName | typeof ROLE_CANARY_ENV, string>;

function passwordSet(tag: string): PasswordSet {
  const set = {
    [ROLE_CANARY_ENV]: `${tag}canary${randomBytes(12).toString('hex')}`,
  } as PasswordSet;
  for (const role of loginRoleNames()) set[role] = `${tag}${randomBytes(12).toString('hex')}`;
  return set;
}

function passwordEnv(set: PasswordSet): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { [ROLE_CANARY_ENV]: set[ROLE_CANARY_ENV] };
  for (const role of loginRoleNames()) env[loginPasswordEnv(role)] = set[role];
  return env;
}

function secretsOf(set: PasswordSet): string[] {
  return Object.values(set);
}

async function startPostgres(name: string, password: string): Promise<number> {
  await preflightDocker();
  const docker = dockerBin();
  try {
    await runCommand(docker, ['image', 'inspect', image]);
  } catch {
    await runCommand(docker, ['build', '-t', image, join(root, 'infra/postgres')], {
      timeoutMs: 900_000,
    });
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
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const client = new pg.Client({ ...config, connectionTimeoutMillis: 1_000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt === 59) throw error;
    } finally {
      await client.end().catch(() => undefined);
    }
    await delay(500);
  }
}

interface MigrateResult {
  code: number | null;
  output: string;
}

function migrate(env: NodeJS.ProcessEnv): Promise<MigrateResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--env-file',
        join(root, 'infra/compose/agentdb.env.example'),
        join(root, 'services/agentdb/dist/bin.js'),
        'migrate',
      ],
      { cwd: root, env, shell: false, windowsHide: true },
    );
    let output = '';
    const timer = setTimeout(() => child.kill(), 120_000);
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

/** Returns the login roles that authenticate with the given password set. */
async function authenticating(port: number, set: PasswordSet): Promise<ExactRoleName[]> {
  const accepted: ExactRoleName[] = [];
  for (const role of loginRoleNames()) {
    const client = new pg.Client({
      host: '127.0.0.1',
      port,
      database: target,
      user: role,
      password: set[role],
      connectionTimeoutMillis: 5_000,
    });
    try {
      await client.connect();
      accepted.push(role);
    } catch (error) {
      if ((error as { code?: string }).code !== '28P01') throw error;
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  return accepted;
}

it('migrate keeps existing role passwords and fails closed on a different set', async () => {
  const container = `agentdb-role-passwords-${randomUUID()}`;
  const adminPassword = randomBytes(16).toString('hex');
  const setA = passwordSet('a');
  const setB = passwordSet('b');
  let artifactRoot: string | undefined;
  let admin: pg.Pool | undefined;
  try {
    const port = await startPostgres(container, adminPassword);
    const connection = {
      host: '127.0.0.1',
      port,
      user: 'postgres',
      password: adminPassword,
      database: 'postgres',
    };
    await waitForPostgres(connection);
    admin = new pg.Pool(connection);
    artifactRoot = await mkdtemp(join(tmpdir(), 'agentdb-role-passwords-'));
    const base = {
      ...subprocessEnv,
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: artifactRoot,
      AGENTDB_PG_HOST: connection.host,
      POSTGRES_HOST_PORT: String(port),
      POSTGRES_USER: connection.user,
      POSTGRES_PASSWORD: adminPassword,
      POSTGRES_DB: target,
      AGENTDB_DATABASE_SETUP: 'manage',
      AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'false',
    };
    const all = loginRoleNames();

    // a. The first install creates every login role with password set A.
    const first = await migrate({ ...base, ...passwordEnv(setA) });
    expect(first.code, first.code === 0 ? '' : 'first migrate failed').toBe(0);
    expect(first.output).toMatch(/migrate ok/);
    expect(await authenticating(port, setA)).toEqual(all);
    expect(await authenticating(port, setB)).toEqual([]);
    const ledger = async () => {
      const client = new pg.Client({ ...connection, database: target });
      await client.connect();
      try {
        const { rows } = await client.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM core.schema_migrations',
        );
        return rows[0]?.n;
      } finally {
        await client.end();
      }
    };
    const appliedBefore = await ledger();

    // b. A second run with set B fails closed, prints no password and changes nothing.
    for (const setup of ['manage', undefined] as const) {
      const env: NodeJS.ProcessEnv = { ...base, ...passwordEnv(setB) };
      if (setup === undefined) delete env['AGENTDB_DATABASE_SETUP'];
      const second = await migrate(env);
      expect(second.code).not.toBe(0);
      expect(second.output).toMatch(/do not accept the supplied passwords/);
      expect(second.output).toMatch(/agentdb_migrator \(28P01\)/);
      expect(second.output).not.toMatch(/migrate ok/);
      for (const secret of [...secretsOf(setA), ...secretsOf(setB), adminPassword])
        expect(second.output).not.toContain(secret);
      expect(await authenticating(port, setA)).toEqual(all);
      expect(await authenticating(port, setB)).toEqual([]);
    }

    // A single wrong password is enough to stop the run.
    const oneWrong = await migrate({
      ...base,
      ...passwordEnv(setA),
      [loginPasswordEnv('agentdb_health')]: setB.agentdb_health,
    });
    expect(oneWrong.code).not.toBe(0);
    expect(oneWrong.output).toMatch(/agentdb_health \(28P01\)/);
    expect(oneWrong.output).not.toMatch(/agentdb_migrator \(/);
    expect(oneWrong.output).not.toContain(setB.agentdb_health);
    expect(await authenticating(port, setA)).toEqual(all);

    // c. Running again with set A succeeds and keeps set A.
    const again = await migrate({ ...base, ...passwordEnv(setA) });
    expect(again.code, again.code === 0 ? '' : 'repeat migrate failed').toBe(0);
    expect(again.output).toMatch(/migrate ok/);
    expect(await authenticating(port, setA)).toEqual(all);
    expect(await authenticating(port, setB)).toEqual([]);
    expect(await ledger()).toBe(appliedBefore);
  } finally {
    const cleanup = await Promise.allSettled([
      admin?.end(),
      artifactRoot ? rm(artifactRoot, { recursive: true, force: true }) : undefined,
      runCommand(dockerBin(), ['rm', '-f', '-v', container]).catch((error: unknown) => {
        if (!(error instanceof Error) || !/No such container/i.test(error.message)) throw error;
      }),
    ]);
    const failure = cleanup.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
}, 600_000);
