import { readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const postgresImageContext = join(repoRoot, 'infra', 'postgres');
export const POSTGRES_IMAGE_DIGEST =
  'sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449';

const forbiddenNames = new Set([
  'PG_VERSION',
  'backup_label',
  'base',
  'global',
  'pg_commit_ts',
  'pg_data',
  'pg_dynshmem',
  'pg_logical',
  'pg_multixact',
  'pg_notify',
  'pg_replslot',
  'pg_serial',
  'pg_snapshots',
  'pg_stat',
  'pg_stat_tmp',
  'pg_subtrans',
  'pg_tblspc',
  'pg_twophase',
  'pg_wal',
  'pg_xact',
  'pg_control',
  'pg_hba.conf',
  'postmaster.pid',
  'postgresql.conf',
  'postgresql.auto.conf',
]);
const forbiddenPath =
  /(^|\/)(docker-entrypoint-initdb\.d|data|seed|seeds|credential|credentials|secret|secrets)(\/|$)/i;
const forbiddenPayload = /\.(sql|sql\.gz|dump|backup|pem|key|crt|env)$/i;
const forbiddenFilename = /(credential|password|secret|seed)/i;

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

export async function validatePostgresImageContext(context = postgresImageContext) {
  const root = resolve(context);
  const files = await walk(root);
  const violations = [];
  for (const file of files) {
    const path = relative(root, file).split(sep).join('/');
    if (path !== 'Dockerfile' && path !== '.dockerignore') violations.push(path);
    if (
      forbiddenNames.has(basename(file)) ||
      forbiddenPath.test(path) ||
      forbiddenPayload.test(path) ||
      forbiddenFilename.test(basename(file))
    ) {
      violations.push(path);
    }
  }

  const dockerfile = await readFile(join(root, 'Dockerfile'), 'utf8');
  const fromLines = dockerfile.match(/^FROM\s+\S+/gim) ?? [];
  const requiredDockerfile = `FROM postgres@${POSTGRES_IMAGE_DIGEST}`;
  if (
    fromLines.length !== 1 ||
    fromLines[0] !== requiredDockerfile ||
    dockerfile.trim() !== requiredDockerfile
  ) {
    violations.push(
      'Dockerfile must contain only the approved PostgreSQL base in its FROM instruction',
    );
  }

  const dockerignore = await readFile(join(root, '.dockerignore'), 'utf8');
  if (dockerignore.trim() !== '*\n!Dockerfile\n!.dockerignore') {
    violations.push('.dockerignore must deny the build context by default');
  }

  if (violations.length > 0) {
    throw new Error(
      `PostgreSQL image context contains forbidden content:\n${violations.join('\n')}`,
    );
  }
  return { context: root, files: files.map((file) => relative(root, file).split(sep).join('/')) };
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) {
  validatePostgresImageContext(process.argv[2])
    .then(({ context }) =>
      process.stdout.write(`PostgreSQL image context is empty and safe: ${context}\n`),
    )
    .catch((error) => {
      process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
      process.exitCode = 1;
    });
}
