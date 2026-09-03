import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { composePaths, dockerBin, readComposeEnv, runCommand, composeQuery } from './compose.mjs';

export async function backupPostgres(options = {}) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
  const dumped = await runCommand(
    dockerBin(env),
    [
      'compose',
      ...(env.AGENTDB_COMPOSE_PROJECT ? ['-p', env.AGENTDB_COMPOSE_PROJECT] : []),
      '--env-file',
      paths.envFile,
      '-f',
      paths.composeFile,
      'exec',
      '-T',
      'postgres',
      'pg_dump',
      '-U',
      user,
      '-d',
      db,
      '--no-owner',
    ],
    { env, cwd: paths.composeDir, timeoutMs: options.timeoutMs ?? 120_000 },
  );
  if (options.outputPath) {
    await writeFile(options.outputPath, dumped.stdout);
  }
  return dumped.stdout;
}

export async function restoreRoleGrants(options = {}) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const statements = [
    'ALTER SCHEMA core OWNER TO agentdb_owner;',
    'GRANT USAGE ON SCHEMA core TO agentdb_owner, agentdb_migrator, agentdb_api, agentdb_coordinator;',
    'GRANT ALL ON ALL TABLES IN SCHEMA core TO agentdb_owner;',
    'GRANT SELECT ON ALL TABLES IN SCHEMA core TO agentdb_migrator, agentdb_api, agentdb_coordinator;',
    'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA core TO agentdb_api, agentdb_coordinator, agentdb_owner;',
    'GRANT USAGE ON SCHEMA pgboss TO agentdb_queue_api, agentdb_queue_coordinator, agentdb_queue_migrator;',
  ];
  for (const sql of statements) {
    await composeQuery(sql, { paths, env });
  }
}

export async function restoreDump(options) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
  const sql = options.sql ?? (options.dumpPath ? await readFile(options.dumpPath, 'utf8') : '');
  if (!sql) {
    throw new Error('restoreDump requires sql or dumpPath');
  }
  await runCommand(
    dockerBin(env),
    [
      'compose',
      ...(env.AGENTDB_COMPOSE_PROJECT ? ['-p', env.AGENTDB_COMPOSE_PROJECT] : []),
      '--env-file',
      paths.envFile,
      '-f',
      paths.composeFile,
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
    ],
    {
      env,
      cwd: paths.composeDir,
      timeoutMs: options.timeoutMs ?? 120_000,
      stdin: sql,
    },
  );
}

export async function copyArtifactStore(sourceDir, targetDir) {
  await mkdir(targetDir, { recursive: true });
  await cp(sourceDir, targetDir, { recursive: true, force: true });
}

export async function captureCommitmentSnapshot(ownerQuery) {
  const rows = await ownerQuery(
    `SELECT
       (SELECT count(*)::int FROM core.runs) AS runs,
       (SELECT count(*)::int FROM core.events) AS events,
       (SELECT count(*)::int FROM core.artifacts) AS artifacts,
       (SELECT count(*)::int FROM core.outbox_messages) AS outbox,
       (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
       (SELECT encode(coalesce((SELECT sha256 FROM core.artifacts ORDER BY created_at LIMIT 1), decode('00', 'hex')), 'hex')) AS artifact_digest`,
  );
  return rows.rows[0] ?? {};
}

export async function restoreIntoEmpty(options) {
  const {
    sourceEnv,
    targetEnv,
    dumpPath,
    artifactSourceDir,
    artifactTargetDir,
    repoRoot,
    prepareTarget,
  } = options;
  const paths = composePaths(repoRoot);
  if (typeof prepareTarget === 'function') {
    await prepareTarget({ paths, env: targetEnv });
  }
  await restoreDump({ paths, env: targetEnv, dumpPath, repoRoot });
  if (artifactSourceDir && artifactTargetDir) {
    await copyArtifactStore(artifactSourceDir, artifactTargetDir);
  }
  return { sourceEnv, targetEnv, dumpPath, artifactTargetDir };
}
