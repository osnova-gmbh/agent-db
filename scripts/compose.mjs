import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  namedStackName,
  resolveStackNames,
  stackLabels,
  testStackName,
} from '../packages/deployment/src/docker/naming.ts';

export const PREFLIGHT_ERROR = 'Docker is required for AgentDb Compose.';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export function composePaths(root = repoRoot) {
  const dir = join(root, 'infra', 'compose');
  return {
    repoRoot: root,
    composeDir: dir,
    composeFile: join(dir, 'compose.yaml'),
    envExample: join(dir, '.env.example'),
    envFile: join(dir, '.env'),
  };
}

export function dockerBin(env = process.env) {
  return env.AGENTDB_DOCKER_BIN || 'docker';
}

export function runCommand(bin, args, options = {}) {
  const { cwd, env = process.env, timeoutMs = 180_000, stdin } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out: ${bin} ${args.join(' ')}`));
    }, timeoutMs);
    if (stdin !== undefined) {
      child.stdin?.write(stdin);
      child.stdin?.end();
    }
    child.stdout?.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`${bin} ${args.join(' ')} exited ${code}: ${(stderr || stdout).trim()}`));
        return;
      }
      resolve({ stdout, stderr, code });
    });
  });
}

export async function preflightDocker(env = process.env) {
  const bin = dockerBin(env);
  try {
    await runCommand(bin, ['version', '--format', '{{.Server.Version}}'], {
      env,
      timeoutMs: 15_000,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`${PREFLIGHT_ERROR} Preflight failed: ${detail}`);
  }
}

export function ensureLocalEnv(paths = composePaths()) {
  if (!existsSync(paths.envFile)) {
    copyFileSync(paths.envExample, paths.envFile);
  }
  return paths.envFile;
}

export function readComposeEnv(paths = composePaths()) {
  ensureLocalEnv(paths);
  const values = {};
  const text = readFileSync(paths.envFile, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    values[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return values;
}

/** Stack of the single-database development fixture when neither the caller nor .env names one. */
export const FIXTURE_STACK = namedStackName('local');

/**
 * The fixture's Compose names, filled in from the naming module: the project from
 * AGENTDB_COMPOSE_PROJECT (caller, then .env, then agentdb-local), the volume and network
 * derived from it unless the caller or .env sets them on their own.
 */
export function fixtureEnvironment(env = process.env, paths = composePaths()) {
  const values = existsSync(paths.envFile) ? readComposeEnv(paths) : {};
  const project = env.AGENTDB_COMPOSE_PROJECT || values.AGENTDB_COMPOSE_PROJECT || FIXTURE_STACK;
  const volume = env.AGENTDB_PG_VOLUME || values.AGENTDB_PG_VOLUME;
  const network = env.AGENTDB_PG_NETWORK || values.AGENTDB_PG_NETWORK;
  const derived =
    volume && network ? undefined : resolveStackNames({ AGENTDB_STACK: project }).derived;
  // The fixture is a test database; proofs set AGENTDB_PURPOSE=proof.
  const labels = stackLabels({
    owner: project,
    purpose: env.AGENTDB_PURPOSE || values.AGENTDB_PURPOSE || 'test',
    createdAt: env.AGENTDB_CREATED_AT || new Date().toISOString(),
  });
  return {
    ...env,
    AGENTDB_OWNER: labels['agentdb.owner'],
    AGENTDB_PURPOSE: labels['agentdb.purpose'],
    AGENTDB_AGENT: '',
    AGENTDB_CREATED_AT: labels['agentdb.created-at'],
    AGENTDB_CLEANUP_PERMITTED: labels['agentdb.cleanup-permitted'],
    AGENTDB_COMPOSE_PROJECT: project,
    AGENTDB_PG_VOLUME: volume || derived.AGENTDB_DB_VOLUME,
    AGENTDB_PG_NETWORK: network || derived.AGENTDB_NETWORK,
    POSTGRES_DB: env.POSTGRES_DB || values.POSTGRES_DB || 'agentdb',
  };
}

/** The fixture's project, volume and network for one stack name, from the naming module. */
export function fixtureNames(project) {
  const { derived } = resolveStackNames({ AGENTDB_STACK: project });
  return {
    AGENTDB_COMPOSE_PROJECT: project,
    AGENTDB_PG_VOLUME: derived.AGENTDB_DB_VOLUME,
    AGENTDB_PG_NETWORK: derived.AGENTDB_NETWORK,
  };
}

/** Fixture names of a test suite: agentdb-test-<suite>-<id>, -db and -network. */
export function testFixtureNames(suite, id) {
  return fixtureNames(testStackName(suite, id));
}

/** Compose arguments for the fixture; `env` must come from fixtureEnvironment. */
export function composeArgs(paths, extra, env = process.env) {
  // Explicit isolated gate override; ordinary deployment retains its own network.
  const testOverride = env.AGENTDB_TEST_COMPOSE_OVERRIDE_FILE;
  return [
    'compose',
    '-p',
    env.AGENTDB_COMPOSE_PROJECT,
    '--env-file',
    paths.envFile,
    '-f',
    paths.composeFile,
    ...(testOverride ? ['-f', testOverride] : []),
    ...extra,
  ];
}

export async function composeConfig(options = {}) {
  const paths = options.paths ?? composePaths();
  await preflightDocker(options.env ?? process.env);
  ensureLocalEnv(paths);
  const env = fixtureEnvironment(options.env ?? process.env, paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['config'], env), {
    env,
    cwd: paths.composeDir,
  });
}

export async function composeUp(options = {}) {
  const paths = options.paths ?? composePaths();
  await preflightDocker(options.env ?? process.env);
  ensureLocalEnv(paths);
  const fresh = fixtureEnvironment(options.env ?? process.env, paths);
  // Keep the created-at label of an existing stack, so a second `up` does not recreate it.
  const existing = await runCommand(
    dockerBin(fresh),
    [
      'volume',
      'inspect',
      '--format',
      '{{ index .Labels "agentdb.created-at" }}',
      fresh.AGENTDB_PG_VOLUME,
    ],
    { env: fresh, timeoutMs: 10_000 },
  ).then(
    ({ stdout }) => stdout.trim(),
    () => '',
  );
  const env = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(existing)
    ? { ...fresh, AGENTDB_CREATED_AT: existing }
    : fresh;
  return runCommand(dockerBin(env), composeArgs(paths, ['up', '-d', '--wait'], env), {
    env,
    cwd: paths.composeDir,
    timeoutMs: 180_000,
  });
}

export async function composeStopService(service, options = {}) {
  const paths = options.paths ?? composePaths();
  await preflightDocker(options.env ?? process.env);
  ensureLocalEnv(paths);
  const env = fixtureEnvironment(options.env ?? process.env, paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['stop', '-t', '0', service], env), {
    env,
    cwd: paths.composeDir,
    timeoutMs: 30_000,
  });
}

export async function composeQuery(sql, options = {}) {
  const paths = options.paths ?? composePaths();
  await preflightDocker(options.env ?? process.env);
  const values = readComposeEnv(paths);
  const env = fixtureEnvironment(options.env ?? process.env, paths);
  const user = options.user ?? (values.POSTGRES_USER || 'agentdb_local');
  const db = options.database ?? env.POSTGRES_DB;
  return runCommand(
    dockerBin(env),
    composeArgs(
      paths,
      ['exec', '-T', 'postgres', 'psql', '-U', user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-c', sql],
      env,
    ),
    { env, cwd: paths.composeDir, timeoutMs: 30_000 },
  );
}

export async function composeReset(options = {}) {
  const paths = options.paths ?? composePaths();
  await preflightDocker(options.env ?? process.env);
  ensureLocalEnv(paths);
  const env = fixtureEnvironment(options.env ?? process.env, paths);
  await runCommand(dockerBin(env), composeArgs(paths, ['down', '-v', '--remove-orphans'], env), {
    env,
    cwd: paths.composeDir,
  });
  const volume = env.AGENTDB_PG_VOLUME;
  try {
    await runCommand(dockerBin(env), ['volume', 'inspect', volume], { env, timeoutMs: 10_000 });
    throw new Error(`named volume ${volume} still exists after reset`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('still exists after reset')) throw err;
  }
}

async function main(argv) {
  const command = argv[0];
  if (command === 'config') {
    const result = await composeConfig();
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'up') {
    await composeUp();
    process.stdout.write('postgres healthy\n');
    return;
  }
  if (command === 'query') {
    const sql = argv.slice(1).join(' ').trim();
    if (!sql) throw new Error('usage: node scripts/compose.mjs query "<sql>"');
    const result = await composeQuery(sql);
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'reset') {
    await composeReset();
    process.stdout.write('compose reset; named volume removed\n');
    return;
  }
  throw new Error('usage: node scripts/compose.mjs <config|up|query|reset>');
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  });
}
