import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const { cwd, env = process.env, timeoutMs = 180_000 } = options;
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

function composeArgs(paths, extra, env = process.env) {
  const project = env.AGENTDB_COMPOSE_PROJECT;
  const prefix = project ? ['compose', '-p', project] : ['compose'];
  return [...prefix, '--env-file', paths.envFile, '-f', paths.composeFile, ...extra];
}

export async function composeConfig(options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['config'], env), {
    env,
    cwd: paths.composeDir,
  });
}

export async function composeBuild(options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['build', 'postgres'], env), {
    env,
    cwd: paths.composeDir,
    timeoutMs: 180_000,
  });
}

export async function composeImageId(options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  const result = await runCommand(
    dockerBin(env),
    composeArgs(paths, ['images', '-q', 'postgres'], env),
    { env, cwd: paths.composeDir, timeoutMs: 30_000 },
  );
  const imageId = result.stdout.trim();
  if (!imageId) throw new Error('Compose PostgreSQL image has not been built');
  return imageId;
}

export async function runPostgresImage(args, options = {}) {
  const env = options.env ?? process.env;
  const imageId = options.imageId ?? (await composeImageId(options));
  return runCommand(dockerBin(env), ['run', '--rm', '--entrypoint', 'sh', imageId, ...args], {
    env,
    timeoutMs: 30_000,
  });
}

export async function composeUp(options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['up', '-d', '--wait', '--build'], env), {
    env,
    cwd: paths.composeDir,
    timeoutMs: 180_000,
  });
}

export async function composeStopService(service, options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  return runCommand(dockerBin(env), composeArgs(paths, ['stop', '-t', '0', service], env), {
    env,
    cwd: paths.composeDir,
    timeoutMs: 30_000,
  });
}

export async function composeQuery(sql, options = {}) {
  const paths = options.paths ?? composePaths();
  const env = options.env ?? process.env;
  await preflightDocker(env);
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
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
  const env = options.env ?? process.env;
  await preflightDocker(env);
  ensureLocalEnv(paths);
  await runCommand(dockerBin(env), composeArgs(paths, ['down', '-v', '--remove-orphans'], env), {
    env,
    cwd: paths.composeDir,
  });
  const values = readComposeEnv(paths);
  const volume = env.AGENTDB_PG_VOLUME || values.AGENTDB_PG_VOLUME || 'agentdb_pg_data';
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
  if (command === 'build') {
    await composeBuild();
    process.stdout.write('postgres image built\n');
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
  throw new Error('usage: node scripts/compose.mjs <build|config|up|query|reset>');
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
