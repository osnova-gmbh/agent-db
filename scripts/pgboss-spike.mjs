import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeArgs,
  composeUp,
  dockerBin,
  fixtureEnvironment,
  preflightDocker,
  readComposeEnv,
  runCommand,
} from './compose.mjs';

export const SPIKE_OWNER_ROLE = 'spike_only_pgboss_owner';
export const SPIKE_RUNTIME_ROLE = 'spike_only_pgboss_runtime';
export const SPIKE_SCHEMA = 'pgboss';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

async function loadPgBoss() {
  const href = pathToFileURL(
    join(repoRoot, 'packages', 'queue-boundary', 'node_modules', 'pg-boss', 'dist', 'index.js'),
  ).href;
  return import(href);
}

function psql(paths, callerEnv, sql, user) {
  const env = fixtureEnvironment(callerEnv, paths);
  const db = env.POSTGRES_DB;
  return runCommand(
    dockerBin(env),
    composeArgs(
      paths,
      [
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        user,
        '-d',
        db,
        '-v',
        'ON_ERROR_STOP=1',
        '-tA',
        '-c',
        sql,
      ],
      env,
    ),
    { env, cwd: paths.composeDir, timeoutMs: 30_000 },
  );
}

function connectionOptions(values, user, password) {
  return {
    host: '127.0.0.1',
    port: Number(values.POSTGRES_HOST_PORT || 55432),
    database: values.POSTGRES_DB || 'agentdb',
    user,
    password,
    schema: SPIKE_SCHEMA,
    supervise: false,
    schedule: false,
  };
}

export async function runPgBossSpike(options = {}) {
  const paths = options.paths ?? {
    ...composePaths(),
    composeFile: join(repoRoot, 'infra', 'compose', 'compose.spike.yaml'),
    envFile: join(repoRoot, 'infra', 'compose', '.env.spike'),
  };
  const env = options.env ?? process.env;
  await preflightDocker(env);
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });

  const values = readComposeEnv(paths);
  const admin = values.POSTGRES_USER || 'agentdb_local';
  const ownerPassword = randomBytes(16).toString('hex');
  const runtimePassword = randomBytes(16).toString('hex');

  try {
    await composeQuery(
      `
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${SPIKE_OWNER_ROLE}') THEN
          DROP OWNED BY ${SPIKE_OWNER_ROLE} CASCADE;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${SPIKE_RUNTIME_ROLE}') THEN
          DROP OWNED BY ${SPIKE_RUNTIME_ROLE} CASCADE;
        END IF;
      END $$;
      DROP ROLE IF EXISTS ${SPIKE_OWNER_ROLE};
      DROP ROLE IF EXISTS ${SPIKE_RUNTIME_ROLE};
      CREATE ROLE ${SPIKE_OWNER_ROLE} LOGIN PASSWORD '${ownerPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
      CREATE ROLE ${SPIKE_RUNTIME_ROLE} LOGIN PASSWORD '${runtimePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
      GRANT CONNECT ON DATABASE ${values.POSTGRES_DB || 'agentdb'} TO ${SPIKE_OWNER_ROLE}, ${SPIKE_RUNTIME_ROLE};
      GRANT CREATE ON DATABASE ${values.POSTGRES_DB || 'agentdb'} TO ${SPIKE_OWNER_ROLE};
      `,
      { paths, env },
    );

    // Catalog-before evidence: the pgboss schema must not exist before the
    // owner installs it. This proves the spike (not a pre-existing object)
    // created the schema and that the runtime role never owned it.
    const schemaExistsBefore = (
      await psql(
        paths,
        env,
        `SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = '${SPIKE_SCHEMA}');`,
        admin,
      )
    ).stdout.trim();

    const { PgBoss } = await loadPgBoss();
    const owner = new PgBoss({
      ...connectionOptions(values, SPIKE_OWNER_ROLE, ownerPassword),
      migrate: true,
      createSchema: true,
    });
    await owner.start();
    const installedVersion = await owner.schemaVersion();
    await owner.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);

    const schemaOwner = (
      await psql(
        paths,
        env,
        `SELECT r.rolname FROM pg_namespace n JOIN pg_roles r ON r.oid = n.nspowner WHERE n.nspname = '${SPIKE_SCHEMA}';`,
        admin,
      )
    ).stdout.trim();
    const tableOwners = (
      await psql(
        paths,
        env,
        `SELECT DISTINCT r.rolname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner WHERE n.nspname = '${SPIKE_SCHEMA}' AND c.relkind IN ('r','p');`,
        admin,
      )
    ).stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);

    await composeQuery(
      `
      GRANT USAGE ON SCHEMA ${SPIKE_SCHEMA} TO ${SPIKE_RUNTIME_ROLE};
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${SPIKE_SCHEMA} TO ${SPIKE_RUNTIME_ROLE};
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${SPIKE_SCHEMA} TO ${SPIKE_RUNTIME_ROLE};
      REVOKE CREATE ON SCHEMA ${SPIKE_SCHEMA} FROM PUBLIC, ${SPIKE_RUNTIME_ROLE};
      REVOKE CREATE ON DATABASE ${values.POSTGRES_DB || 'agentdb'} FROM ${SPIKE_RUNTIME_ROLE};
      `,
      { paths, env },
    );

    const runtime = new PgBoss({
      ...connectionOptions(values, SPIKE_RUNTIME_ROLE, runtimePassword),
      migrate: false,
      createSchema: false,
    });
    await runtime.start();
    const runtimeVersion = await runtime.schemaVersion();
    await runtime.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);

    let ddlDenied = null;
    try {
      await psql(paths, env, 'CREATE TABLE pgboss.spike_should_fail(id int);', SPIKE_RUNTIME_ROLE);
    } catch (err) {
      ddlDenied = err instanceof Error ? err.message : String(err);
    }

    let migrateDenied = null;
    const runtimeMigrate = new PgBoss({
      ...connectionOptions(values, SPIKE_RUNTIME_ROLE, runtimePassword),
      schema: 'spike_only_pgboss_new',
      migrate: true,
      createSchema: true,
    });
    try {
      await runtimeMigrate.start();
      await runtimeMigrate.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
    } catch (err) {
      migrateDenied = err instanceof Error ? err.message : String(err);
    }

    return {
      packageVersion: '12.27.0',
      schemaVersion: installedVersion,
      runtimeVersion,
      schemaExistsBefore,
      schemaOwner,
      tableOwners,
      ddlDenied,
      migrateDenied,
    };
  } finally {
    await composeReset({ paths, env }).catch(() => undefined);
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const evidence = await runPgBossSpike();
  console.log(JSON.stringify(evidence, null, 2));
}
