// AgentDB standalone launcher. Every Docker and PostgreSQL name comes from the naming module
// (packages/deployment/src/docker/naming.ts); the values a user sets live in one file,
// infra/compose/agentdb.env, written by `agentdb init`. The compose files read the names only
// from this launcher and stop with an error when started without it.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockerBin, preflightDocker, runCommand } from './compose.mjs';
import {
  NamingError,
  cleanupLabelFilters,
  dedicatedStackName,
  mayCleanUp,
  namedStackName,
  postgresName,
  resolveStackNames,
  stackEnvironment,
} from '../packages/deployment/src/docker/naming.ts';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const composeDir = join(repoRoot, 'infra', 'compose');
const standaloneFile = join(composeDir, 'standalone.yaml');
const envExample = join(composeDir, 'agentdb.env.example');
const envFile = join(composeDir, 'agentdb.env');
/** The settings file from before T2144; `init` and every command migrate it into agentdb.env. */
const legacyEnvFile = join(composeDir, '.env.standalone');

/** Database name of installs created before T2144, when their file did not set one. */
const LEGACY_DEFAULT_DATABASE = 'agentdb';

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

function setValue(text, key, value) {
  const line = new RegExp(`^${key}=.*$`, 'm');
  if (line.test(text)) return text.replace(line, () => `${key}=${value}`);
  return `${text.replace(/\n*$/, '\n')}${key}=${value}\n`;
}

// Old setting -> agentdb.env setting. Names a pre-T2144 stack already uses stay as they are:
// Docker cannot rename volumes, so the migrated file pins each of them on its own.
const LEGACY_NAME_SETTINGS = [
  ['AGENTDB_PG_VOLUME', 'AGENTDB_DB_VOLUME'],
  ['AGENTDB_ARTIFACT_VOLUME', 'AGENTDB_ARTIFACTS_VOLUME'],
  ['AGENTDB_PG_NETWORK', 'AGENTDB_NETWORK'],
];
// Old settings that the naming module now derives; they are dropped from the migrated file.
const LEGACY_DROPPED = new Set([
  'COMPOSE_PROJECT_NAME',
  'POSTGRES_DB',
  'AGENTDB_STABLE_CONTAINER_NAME',
  'AGENTDB_PG_HOST',
  'AGENTDB_COMPOSE_OWNER',
  'AGENTDB_COMPOSE_CREATED_AT',
  'AGENTDB_CLEANUP_PERMITTED',
  'AGENTDB_POSTGRES_IMAGE',
  ...LEGACY_NAME_SETTINGS.map(([old]) => old),
]);

/**
 * Translates a pre-T2144 `.env.standalone` into the text of an `agentdb.env` that keeps the
 * existing stack, volumes, network, database and in-network database host name.
 */
function migrateLegacyEnvText(text) {
  const legacy = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) legacy[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  const missing = ['COMPOSE_PROJECT_NAME', ...LEGACY_NAME_SETTINGS.map(([old]) => old)].filter(
    (key) => !legacy[key],
  );
  if (missing.length) {
    throw new Error(
      `.env.standalone does not name ${missing.join(', ')}. Add the names the running stack uses ` +
        '(see docker volume ls and docker network ls), then run agentdb init again.',
    );
  }
  const database = legacy.POSTGRES_DB || LEGACY_DEFAULT_DATABASE;
  const header = [
    '# AgentDB settings, migrated from .env.standalone by agentdb init.',
    '# The existing stack keeps its names: Docker cannot rename volumes. To move to the',
    '# standard names, follow "Move a stack to the standard names" in docs/operations.md#install.',
    '',
    `AGENTDB_STACK=${legacy.COMPOSE_PROJECT_NAME}`,
    `AGENTDB_DATABASE=${database}`,
    ...(database.includes('-') ? [`AGENTDB_POSTGRES_DATABASE=${database}`] : []),
    'AGENTDB_PURPOSE=install',
    `AGENTDB_CREATED_AT=${legacy.AGENTDB_COMPOSE_CREATED_AT && legacy.AGENTDB_COMPOSE_CREATED_AT !== 'unknown' ? legacy.AGENTDB_COMPOSE_CREATED_AT : new Date().toISOString()}`,
    ...LEGACY_NAME_SETTINGS.map(([old, current]) => `${current}=${legacy[old]}`),
    // The database service was called postgres; certificates may name that host.
    'AGENTDB_DB_HOST=postgres',
    ...(legacy.AGENTDB_POSTGRES_IMAGE ? [`AGENTDB_DB_IMAGE=${legacy.AGENTDB_POSTGRES_IMAGE}`] : []),
    '',
  ];
  const kept = text
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return false;
      return !LEGACY_DROPPED.has(trimmed.slice(0, trimmed.indexOf('=')));
    })
    .join('\n');
  const migrated = `${header.join('\n')}${kept}\n`;
  // Fail now, not at the next start, when a migrated name breaks the naming rules.
  resolveStackNames(readEnvText(migrated));
  return migrated;
}

function readEnvText(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) values[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return values;
}

function migrateLegacyEnv({ legacyPath = legacyEnvFile, path = envFile } = {}) {
  const text = migrateLegacyEnvText(readFileSync(legacyPath, 'utf8'));
  writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
  return path;
}

function freshEnvText({ database, stack, agent, purpose, overrides = {} }) {
  const replacements = {
    ...(stack ? { AGENTDB_STACK: stack } : {}),
    ...(database ? { AGENTDB_DATABASE: database } : {}),
    ...(agent ? { AGENTDB_AGENT: agent } : {}),
    ...(purpose ? { AGENTDB_PURPOSE: purpose } : {}),
    AGENTDB_CREATED_AT: new Date().toISOString(),
    POSTGRES_PASSWORD: secret(16),
    AGENTDB_WORKER_CREDENTIAL: secret(16),
    AGENTDB_PROVIDER_CALLBACK_SECRET: secret(16),
    AGENTDB_PASSWORD_agentdb_migrator: secret(16),
    AGENTDB_PASSWORD_agentdb_queue_migrator: secret(16),
    AGENTDB_PASSWORD_agentdb_api: secret(16),
    AGENTDB_PASSWORD_agentdb_queue_api: secret(16),
    AGENTDB_PASSWORD_agentdb_coordinator: secret(16),
    AGENTDB_PASSWORD_agentdb_queue_coordinator: secret(16),
    AGENTDB_ROLE_CANARY: secret(16),
    ...overrides,
  };
  let text = readFileSync(envExample, 'utf8');
  for (const [key, value] of Object.entries(replacements)) text = setValue(text, key, value);
  resolveStackNames(readEnvText(text));
  return text;
}

/**
 * Writes the settings file when it is missing: migrated from `.env.standalone` when that exists
 * next to it, otherwise fresh from agentdb.env.example with new secrets.
 */
function ensureEnv(options = {}) {
  const {
    database,
    path = envFile,
    legacyPath = path === envFile ? legacyEnvFile : null,
  } = options;
  if (!existsSync(path) && legacyPath && existsSync(legacyPath)) {
    migrateLegacyEnv({ legacyPath, path });
  }
  if (existsSync(path)) {
    if (database) {
      const configured = readEnvFile(path).AGENTDB_DATABASE || 'db';
      if (postgresName(database, '--database') !== postgresName(configured, 'AGENTDB_DATABASE')) {
        throw new Error(
          'The existing agentdb.env uses a different AGENTDB_DATABASE. Use --settings for a second stack.',
        );
      }
    }
    return path;
  }
  writeFileSync(path, freshEnvText(options), { flag: 'wx', mode: 0o600 });
  return path;
}

/** The Compose environment: the settings file, the caller's environment, then every name. */
function composeEnvironment(env = process.env, path = envFile) {
  const merged = { ...readEnvFile(path), ...env };
  return { ...merged, ...stackEnvironment(merged, { createdAt: new Date().toISOString() }) };
}

function composeArgs(extra, env, path = envFile, adoption = null) {
  // Test-only overrides; several files are separated by the platform path delimiter.
  const testOverrides = (env.AGENTDB_TEST_STANDALONE_COMPOSE_OVERRIDE_FILE ?? '')
    .split(delimiter)
    .filter(Boolean);
  if (adoption) testOverrides.push(adoption);
  return [
    'compose',
    '-p',
    env.AGENTDB_STACK,
    '--env-file',
    path,
    '-f',
    standaloneFile,
    ...(env.AGENTDB_DEPLOYMENT_MODE === 'production' ? ['-f', join(composeDir, 'pq.yaml')] : []),
    ...testOverrides.flatMap((file) => ['-f', file]),
    ...extra,
  ];
}

/** The stack's database service for scripts/backup-restore.mjs (`options.stack`). */
function databaseStack(env = process.env, { path = envFile } = {}) {
  const merged = composeEnvironment(env, path);
  return {
    env: merged,
    cwd: composeDir,
    args: (extra) => composeArgs(extra, merged, path),
    service: 'db',
    user: merged.POSTGRES_USER || 'postgres',
    database: merged.AGENTDB_POSTGRES_DATABASE,
  };
}

// Volumes and the network of standalone.yaml, by Compose key, with the setting that names them.
const STACK_RESOURCES = [
  ['volume', 'pg_data', 'AGENTDB_DB_VOLUME'],
  ['volume', 'artifact_data', 'AGENTDB_ARTIFACTS_VOLUME'],
  ['volume', 'module_control', 'AGENTDB_MODULE_CONTROL_VOLUME'],
  ['network', 'agentdb', 'AGENTDB_NETWORK'],
];
const LABEL_SETTINGS = {
  'agentdb.purpose': 'AGENTDB_PURPOSE',
  'agentdb.owner': 'AGENTDB_OWNER',
  'agentdb.agent': 'AGENTDB_AGENT',
  'agentdb.created-at': 'AGENTDB_CREATED_AT',
  'agentdb.cleanup-permitted': 'AGENTDB_CLEANUP_PERMITTED',
};

/**
 * Existing volumes and networks whose agentdb labels differ from this stack's, for example those
 * of a stack created before T2144. Docker cannot relabel them, and Compose would offer to
 * recreate them (deleting the data), so the launcher mounts them as external instead.
 */
async function adoptedResources(env, { run = runCommand } = {}) {
  const bin = dockerBin(env);
  const adopted = [];
  for (const [kind, key, setting] of STACK_RESOURCES) {
    const name = env[setting];
    const labels = await run(bin, [kind, 'inspect', '--format', '{{json .Labels}}', name], {
      env,
      timeoutMs: 30_000,
    }).then(
      ({ stdout }) => JSON.parse(stdout.trim() || 'null') ?? {},
      () => undefined,
    );
    if (labels === undefined) continue;
    const ours =
      labels['agentdb.repository'] === 'agent-db' &&
      Object.entries(LABEL_SETTINGS).every(([label, value]) => labels[label] === env[value]);
    if (!ours) adopted.push({ kind, key, name });
  }
  return adopted;
}

function adoptionOverride(adopted) {
  const section = (kind) =>
    adopted
      .filter((resource) => resource.kind === kind)
      .map(
        ({ key, name }) =>
          `  ${key}:\n    name: ${JSON.stringify(name)}\n    external: true\n    labels: !reset {}\n` +
          (kind === 'network' ? '    driver: !reset\n' : ''),
      )
      .join('');
  const volumes = section('volume');
  const networks = section('network');
  return (
    '# Generated by scripts/agentdb.mjs: existing resources adopted as they are.\n' +
    (volumes ? `volumes:\n${volumes}` : '') +
    (networks ? `networks:\n${networks}` : '')
  );
}

async function runCompose(command, env = process.env, { path = envFile, run = runCommand } = {}) {
  await preflightDocker(env);
  ensureEnv({ path });
  const merged = composeEnvironment(env, path);
  const adopted = await adoptedResources(merged, { run });
  const scratch = adopted.length ? mkdtempSync(join(tmpdir(), 'agentdb-adopt-')) : null;
  try {
    let adoption = null;
    if (scratch) {
      adoption = join(scratch, 'adopted.yaml');
      writeFileSync(adoption, adoptionOverride(adopted), { mode: 0o600 });
    }
    const result = await run(dockerBin(merged), composeArgs(command, merged, path, adoption), {
      cwd: composeDir,
      env: merged,
      timeoutMs: 600_000,
      // No prompt can wait for an answer: Compose reads end of input.
      stdin: '',
    });
    return { ...result, adopted };
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Removes the containers, volumes and networks of one disposable stack by label. Docker selects
 * by repository, owner and cleanup-permitted=true; each resource's own labels are then checked
 * again, so an install (cleanup-permitted=false) or a resource without the labels is never
 * removed.
 */
async function cleanupByLabels(env, owner, { run = runCommand } = {}) {
  const bin = dockerBin(env);
  const filters = cleanupLabelFilters(owner).flatMap((value) => ['--filter', `label=${value}`]);
  const removed = [];
  for (const kind of ['container', 'volume', 'network']) {
    // -a: an exited container (the one-shot migrator) still holds its volumes.
    const all = kind === 'container' ? ['-a'] : [];
    const listed = await run(bin, [kind, 'ls', ...all, '-q', ...filters], {
      env,
      timeoutMs: 60_000,
    });
    for (const id of listed.stdout.split(/\r?\n/).filter(Boolean)) {
      const inspected = await run(
        bin,
        [
          kind,
          'inspect',
          '--format',
          kind === 'container' ? '{{json .Config.Labels}}' : '{{json .Labels}}',
          id,
        ],
        { env, timeoutMs: 60_000 },
      );
      if (!mayCleanUp(JSON.parse(inspected.stdout.trim() || 'null'), owner)) continue;
      if (kind === 'container') await run(bin, ['rm', '-f', id], { env, timeoutMs: 60_000 });
      if (kind === 'volume') await run(bin, ['volume', 'rm', '-f', id], { env, timeoutMs: 60_000 });
      if (kind === 'network') await run(bin, ['network', 'rm', id], { env, timeoutMs: 60_000 });
      removed.push(`${kind} ${id}`);
    }
  }
  return removed;
}

function optionValue(argv, name) {
  const position = argv.indexOf(name);
  if (position === -1) return undefined;
  const value = argv[position + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}

function initOptions(argv) {
  const database = optionValue(argv, '--database');
  if (database) postgresName(database, '--database');
  const agent = optionValue(argv, '--agent');
  const name = optionValue(argv, '--name');
  if (agent && name) throw new Error('Use --agent or --name, not both.');
  const stack = agent ? dedicatedStackName(agent) : name ? namedStackName(name) : undefined;
  return { database, agent, stack, purpose: 'install' };
}

const USAGE =
  'usage: node scripts/agentdb.mjs <init|names|database-check|start|status|logs|verify|stop|reset|cleanup|compose> ' +
  '[--settings PATH] [--database NAME] [--agent ID | --name NAME] [--allow-similar] [--no-build] [--confirm]';

async function main(argv) {
  const command = argv[0];
  // Not --env-file: Node reads that option itself, even after the script name.
  const settings = optionValue(argv, '--settings');
  const path = settings ? resolve(settings) : envFile;
  // --stable is accepted for old scripts; the names now always come from agentdb.env.
  const env = process.env;
  if (command === 'init') {
    const options = initOptions(argv);
    const existed = existsSync(path);
    ensureEnv({ ...options, path });
    process.stdout.write(`${existed ? 'kept' : 'wrote'} ${path}\n`);
    return;
  }
  if (
    !['cleanup', 'compose'].includes(command) &&
    argv.includes('--database') &&
    command !== 'database-check'
  ) {
    throw new Error('--database is supported by init and database-check');
  }
  if (command === 'names') {
    ensureEnv({ path });
    const names = composeEnvironment(env, path);
    const keys = Object.keys(stackEnvironment(names, { createdAt: names.AGENTDB_CREATED_AT }));
    const shown = Object.fromEntries(keys.map((key) => [key, names[key]]));
    process.stdout.write(
      argv.includes('--json')
        ? `${JSON.stringify(shown, null, 2)}\n`
        : Object.entries(shown)
            .map(([key, value]) => `${key}=${value}`)
            .join('\n') + '\n',
    );
    return;
  }
  if (command === 'database-check') {
    if (!existsSync(path) && !existsSync(legacyEnvFile)) {
      throw new Error('Run agentdb init before database-check');
    }
    const database = optionValue(argv, '--database');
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
      { ...env, ...(database ? { AGENTDB_DATABASE: database } : {}) },
      { path },
    );
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'start') {
    const startEnv = {
      ...env,
      ...(argv.includes('--allow-similar') ? { AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES: 'true' } : {}),
    };
    try {
      // --no-build starts prebuilt images agentdb-db:<tag> and agentdb-service:<tag>.
      const build = argv.includes('--no-build') ? ['--no-build', '--pull', 'never'] : ['--build'];
      await runCompose(['up', '-d', ...build, '--wait', '--remove-orphans'], startEnv, { path });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${message}\nIf the migrator failed, run agentdb database-check to see database name matches.`,
      );
    }
    process.stdout.write('standalone stack ready\n');
    return;
  }
  if (command === 'status') {
    process.stdout.write((await runCompose(['ps'], env, { path })).stdout);
    return;
  }
  if (command === 'logs') {
    const service = argv[1] && !argv[1].startsWith('--') ? argv[1] : '';
    const result = await runCompose(['logs', ...(service ? [service] : []), '--tail', '200'], env, {
      path,
    });
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'verify') {
    const result = await runCompose(['run', '--rm', '--no-deps', 'migrator', 'verify'], env, {
      path,
    });
    process.stdout.write(result.stdout || 'verify ok\n');
    return;
  }
  if (command === 'stop') {
    await runCompose(['stop'], env, { path });
    process.stdout.write('standalone stack stopped\n');
    return;
  }
  if (command === 'reset') {
    if (!argv.includes('--confirm')) {
      throw new Error('reset requires --confirm to remove persistent volumes');
    }
    const { adopted } = await runCompose(['down', '-v', '--remove-orphans'], env, { path });
    // `down -v` leaves external volumes; an adopted volume belongs to this stack, so remove it.
    const merged = composeEnvironment(env, path);
    for (const { kind, name } of adopted) {
      await runCommand(
        dockerBin(merged),
        [kind, 'rm', ...(kind === 'volume' ? ['-f'] : []), name],
        {
          env: merged,
          timeoutMs: 60_000,
        },
      );
    }
    process.stdout.write('standalone stack reset\n');
    return;
  }
  if (command === 'compose') {
    // Any other Compose command, with the launcher's names: agentdb compose -- build migrator
    const separator = argv.indexOf('--');
    const args = separator === -1 ? argv.slice(1) : argv.slice(separator + 1);
    const result = await runCompose(args, env, { path });
    process.stdout.write(result.stdout);
    return;
  }
  if (command === 'cleanup') {
    const owner = argv[1];
    if (!owner) throw new Error('usage: node scripts/agentdb.mjs cleanup <disposable-stack-name>');
    const removed = await cleanupByLabels(env, owner);
    process.stdout.write(`cleanup complete for owner ${owner}: ${removed.length} removed\n`);
    return;
  }
  throw new Error(USAGE);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main(process.argv.slice(2)).catch((err) => {
    const message =
      err instanceof NamingError
        ? `naming: ${err.message}`
        : err instanceof Error
          ? err.message
          : err;
    process.stderr.write(`${message}\n`);
    process.exit(1);
  });
}

export {
  composeDir,
  standaloneFile,
  envFile,
  envExample,
  legacyEnvFile,
  ensureEnv,
  readEnvFile,
  readEnvText,
  migrateLegacyEnv,
  migrateLegacyEnvText,
  composeEnvironment,
  composeArgs,
  adoptedResources,
  adoptionOverride,
  databaseStack,
  runCompose,
  cleanupByLabels,
};
