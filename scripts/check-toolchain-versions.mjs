import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeQuery } from './compose.mjs';

export const EXPECTED_NODE_MAJOR = 22;
export const EXPECTED_POSTGRES_MAJOR = 17;
export const EXPECTED_POSTGRES_IMAGE =
  'postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export function reportedMajor(name, version) {
  const match = String(version)
    .trim()
    .match(/^v?(\d+)(?:\.|$)/);
  if (!match) {
    throw new Error(`${name} reported an unreadable version: ${JSON.stringify(version)}`);
  }
  return Number(match[1]);
}

export function assertToolchainVersions({ nodeVersion, postgresVersion }) {
  const nodeMajor = reportedMajor('Node.js', nodeVersion);
  if (nodeMajor !== EXPECTED_NODE_MAJOR) {
    throw new Error(
      `Node.js major ${nodeMajor} is unsupported; expected major ${EXPECTED_NODE_MAJOR}.`,
    );
  }

  const postgresMajor = reportedMajor('PostgreSQL', postgresVersion);
  if (postgresMajor !== EXPECTED_POSTGRES_MAJOR) {
    throw new Error(
      `PostgreSQL major ${postgresMajor} is unsupported; expected major ${EXPECTED_POSTGRES_MAJOR}.`,
    );
  }

  return { nodeMajor, postgresMajor };
}

export function pinnedPostgresMajor() {
  const manifest = JSON.parse(
    readFileSync(join(repoRoot, 'docs', 'release-manifest.json'), 'utf8'),
  );
  return String(manifest.postgres.major);
}

export function validatePostgresImageContext(root = repoRoot) {
  const context = join(root, 'infra', 'postgres');
  const entries = readdirSync(context, { recursive: true }).map(String).sort();
  const unexpected = entries.filter((entry) => !['.dockerignore', 'Dockerfile'].includes(entry));
  if (unexpected.length > 0) {
    throw new Error(`infra/postgres contains forbidden image payloads: ${unexpected.join(', ')}`);
  }
  const dockerfile = readFileSync(join(context, 'Dockerfile'), 'utf8');
  const dockerignore = readFileSync(join(context, '.dockerignore'), 'utf8');
  const instructions = dockerfile
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  if (instructions.length !== 1 || instructions[0] !== `FROM ${EXPECTED_POSTGRES_IMAGE}`) {
    throw new Error(`infra/postgres/Dockerfile must contain only FROM ${EXPECTED_POSTGRES_IMAGE}`);
  }
  if (dockerignore.trim() !== '*\n!Dockerfile\n!.dockerignore') {
    throw new Error('infra/postgres/.dockerignore must exclude every non-definition payload');
  }
  return EXPECTED_POSTGRES_IMAGE;
}

export async function queryPostgresVersion(options = {}) {
  const result = await composeQuery("COPY (SELECT current_setting('server_version')) TO STDOUT;", {
    paths: options.paths,
    env: options.env,
  });
  return result.stdout.trim();
}

export async function checkToolchainVersions(options = {}) {
  const env = options.env ?? process.env;
  const nodeVersion = options.nodeVersion ?? env.AGENTDB_CHECK_NODE_VERSION ?? process.version;
  validatePostgresImageContext(options.paths?.repoRoot ?? repoRoot);
  const postgresVersion =
    options.postgresVersion ??
    env.AGENTDB_CHECK_POSTGRES_VERSION ??
    (env.AGENTDB_CHECK_LIVE_POSTGRES === '1'
      ? await queryPostgresVersion({ paths: options.paths, env })
      : pinnedPostgresMajor());
  return assertToolchainVersions({ nodeVersion, postgresVersion });
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  checkToolchainVersions()
    .then(({ nodeMajor, postgresMajor }) => {
      process.stdout.write(
        `toolchain versions ok: Node.js ${nodeMajor}, PostgreSQL ${postgresMajor}\n`,
      );
    })
    .catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exitCode = 1;
    });
}
