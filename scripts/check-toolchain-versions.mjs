import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeQuery } from './compose.mjs';

// Node 24.6.0 is the first release whose node:crypto signs and verifies ML-DSA.
export const EXPECTED_NODE_MAJOR = 24;
export const MINIMUM_NODE_MINOR = 6;
export const EXPECTED_POSTGRES_MAJOR = 17;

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
  const nodeMinor = Number(/^v?\d+\.(\d+)/.exec(String(nodeVersion).trim())?.[1] ?? 0);
  if (nodeMinor < MINIMUM_NODE_MINOR) {
    throw new Error(
      `Node.js ${String(nodeVersion).trim()} is unsupported; ML-DSA needs ${EXPECTED_NODE_MAJOR}.${MINIMUM_NODE_MINOR}.0 or later.`,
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
