import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockerBin, preflightDocker, runCommand } from './compose.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const composeDir = join(repoRoot, 'infra', 'compose');
const standaloneFile = join(composeDir, 'standalone.yaml');
const stableOverride = join(composeDir, 'standalone.stable.yaml');
const envExample = join(composeDir, '.env.standalone.example');
const envFile = join(composeDir, '.env.standalone');

function secret(bytes = 24) {
  return randomBytes(bytes).toString('hex');
}

function readEnvFile(path) {
  const values = {};
  if (!existsSync(path)) return values;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    values[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return values;
}

function composeFiles(stable) {
  return stable ? ['-f', standaloneFile, '-f', stableOverride] : ['-f', standaloneFile];
}

function composeArgs(extra, stable, env) {
  const project = env.COMPOSE_PROJECT_NAME;
  const prefix = project ? ['compose', '-p', project] : ['compose'];
  // Test-only overrides; several files are separated by the platform path delimiter.
  const testOverrides = (env.AGENTDB_TEST_STANDALONE_COMPOSE_OVERRIDE_FILE ?? '')
    .split(delimiter)
    .filter(Boolean);
  return [
    ...prefix,
    '--env-file',
    envFile,
    ...composeFiles(stable),
    ...testOverrides.flatMap((file) => ['-f', file]),
    ...extra,
  ];
}

function ensureEnv(stable, database, { path = envFile, overrides = {} } = {}) {
  if (database && existsSync(path)) {
    const configured = readEnvFile(path).POSTGRES_DB || 'agentdb';
    if (database !== configured) {
      throw new Error(
        'The existing .env.standalone uses a different POSTGRES_DB. Use a separate checkout for a new standalone stack.',
      );
    }
  }
  if (!existsSync(path)) {
    const access = secret(16);
    const objectSecret = secret(24);
    const replacements = {
      ...(database ? { POSTGRES_DB: database } : {}),
      POSTGRES_PASSWORD: secret(16),
      AGENTDB_OBJECT_STORE_ACCESS_KEY: access,
      AGENTDB_OBJECT_STORE_SECRET_KEY: objectSecret,
      MINIO_ROOT_USER: access,
      MINIO_ROOT_PASSWORD: objectSecret,
      AGENTDB_WORKER_CREDENTIAL: secret(16),
      AGENTDB_PROVIDER_CALLBACK_SECRET: secret(16),
      AGENTDB_PASSWORD_agentdb_migrator: secret(16),
      AGENTDB_PASSWORD_agentdb_queue_migrator: secret(16),
      AGENTDB_PASSWORD_agentdb_api: secret(16),
      AGENTDB_PASSWORD_agentdb_queue_api: secret(16),
      AGENTDB_PASSWORD_agentdb_coordinator: secret(16),
      AGENTDB_PASSWORD_agentdb_queue_coordinator: secret(16),
      AGENTDB_ROLE_CANARY: secret(16),
    };
    let text = readFileSync(envExample, 'utf8');
    for (const [key, value] of Object.entries(replacements)) {
      text = text.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);
    }
    if (stable) {
      text = text.replace(/^COMPOSE_PROJECT_NAME=.*$/m, 'COMPOSE_PROJECT_NAME=hndb');
    }
    text = text.replace(
      /^AGENTDB_COMPOSE_CREATED_AT=.*$/m,
      `AGENTDB_COMPOSE_CREATED_AT=${new Date().toISOString()}`,
    );
    for (const [key, value] of Object.entries(overrides)) {
      const setting = new RegExp(`^${key}=.*$`, 'm');
      if (setting.test(text)) text = text.replace(setting, () => `${key}=${value}`);
      else text += `\n${key}=${value}\n`;
    }
    writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
  }
  return path;
}

async function runCompose(command, stable, env = process.env) {
  await preflightDocker(env);
  ensureEnv(stable);
  const merged = { ...readEnvFile(envFile), ...env };
  return runCommand(dockerBin(env), composeArgs(command, stable, merged), {
    cwd: composeDir,
    env: merged,
    timeoutMs: 600_000,
  });
}

async function cleanupByLabels(env, owner) {
  const bin = dockerBin(env);
  const filter = [`agentdb.owner=${owner}`, 'agentdb.cleanup-permitted=true'];
  for (const kind of ['container', 'volume', 'network']) {
    const args = [kind, 'ls', '-q', ...filter.flatMap((value) => ['--filter', `label=${value}`])];
    const listed = await runCommand(bin, args, { env, timeoutMs: 60_000 });
    for (const id of listed.stdout.split(/\r?\n/).filter(Boolean)) {
      if (kind === 'container') await runCommand(bin, ['rm', '-f', id], { env, timeoutMs: 60_000 });
      if (kind === 'volume')
        await runCommand(bin, ['volume', 'rm', '-f', id], { env, timeoutMs: 60_000 });
      if (kind === 'network')
        await runCommand(bin, ['network', 'rm', id], { env, timeoutMs: 60_000 });
    }
  }
}

function databaseArg(argv, command) {
  const position = argv.indexOf('--database');
  if (position === -1) return undefined;
  if (command !== 'init' && command !== 'database-check') {
    throw new Error('--database is supported by init and database-check');
  }
  const name = argv[position + 1];
  if (
    !name ||
    !/^[a-z][a-z0-9_-]{0,62}$/.test(name) ||
    ['postgres', 'template0', 'template1'].includes(name)
  ) {
    throw new Error(
      '--database must be 1–63 lowercase letters, digits, underscores or hyphens, start with a letter, and use a non-system name',
    );
  }
  return name;
}

async function main(argv) {
  const command = argv[0];
  const stable = argv.includes('--stable');
  const database = databaseArg(argv, command);
  if (command === 'init') {
    ensureEnv(stable, database);
    process.stdout.write(`wrote ${envFile}\n`);
    return;
  }
  if (command === 'database-check') {
    if (!existsSync(envFile)) throw new Error('Run hndb init before database-check');
    const env = { ...process.env, ...(database ? { POSTGRES_DB: database } : {}) };
    const result = await runCompose(
      [
        'run',
        '--build',
        '--quiet-build',
        '--rm',
        '--no-deps',
        '-T',
        '-e',
        'AGENTDB_DATABASE_SETUP=check',
        'migrator',
      ],
      stable,
      env,
    );
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'start') {
    const env = {
      ...process.env,
      ...(argv.includes('--allow-similar') ? { AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'true' } : {}),
    };
    try {
      await runCompose(['up', '-d', '--build', '--wait'], stable, env);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${message}\nIf the migrator failed, run hndb database-check to see database name matches.`,
      );
    }
    process.stdout.write('standalone stack ready\n');
    return;
  }
  if (command === 'status') {
    const result = await runCompose(['ps'], stable);
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'logs') {
    const service = argv[1] && !argv[1].startsWith('--') ? argv[1] : '';
    const result = await runCompose(
      ['logs', ...(service ? [service] : []), '--tail', '200'],
      stable,
    );
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'verify') {
    const result = await runCompose(['run', '--rm', '--no-deps', 'migrator', 'verify'], stable);
    process.stdout.write(result.stdout || 'verify ok\n');
    return;
  }
  if (command === 'stop') {
    await runCompose(['stop'], stable);
    process.stdout.write('standalone stack stopped\n');
    return;
  }
  if (command === 'reset') {
    if (!argv.includes('--confirm')) {
      throw new Error('reset requires --confirm to remove persistent volumes');
    }
    await runCompose(['down', '-v', '--remove-orphans'], stable);
    process.stdout.write('standalone stack reset\n');
    return;
  }
  if (command === 'cleanup') {
    const owner = argv[1];
    if (!owner) throw new Error('usage: node scripts/hndb.mjs cleanup <owner-label>');
    await cleanupByLabels(process.env, owner);
    process.stdout.write(`cleanup complete for owner ${owner}\n`);
    return;
  }
  throw new Error(
    'usage: node scripts/hndb.mjs <init|database-check|start|status|logs|verify|stop|reset|cleanup> [--stable] [--database NAME] [--allow-similar] [--confirm]',
  );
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

export { composeDir, standaloneFile, envFile, ensureEnv, readEnvFile, runCompose, cleanupByLabels };
