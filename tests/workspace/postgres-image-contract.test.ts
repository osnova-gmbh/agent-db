import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const imageContext = join(repoRoot, 'infra', 'postgres');
const postgresDigest =
  'postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449';
const scratch = new Set<string>();

async function contextFiles(root: string, current = root): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const path = join(current, entry.name);
    if (entry.isDirectory()) files.push(...(await contextFiles(root, path)));
    else files.push(relative(root, path).replaceAll('\\', '/'));
  }
  return files.sort();
}

async function validateImageContext(root: string): Promise<void> {
  const files = await contextFiles(root);
  const unexpected = files.filter((file) => !['.dockerignore', 'Dockerfile'].includes(file));
  if (unexpected.length > 0) {
    throw new Error(
      `PostgreSQL image context contains forbidden artifacts: ${unexpected.join(', ')}`,
    );
  }

  const dockerfile = await readFile(join(root, 'Dockerfile'), 'utf8');
  const instructions = dockerfile
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  if (instructions.length !== 1 || instructions[0] !== `FROM ${postgresDigest}`) {
    throw new Error('PostgreSQL Dockerfile must contain only the approved digest-pinned base');
  }
}

afterEach(async () => {
  await Promise.all([...scratch].map((dir) => rm(dir, { recursive: true, force: true })));
  scratch.clear();
});

describe('PostgreSQL image build context', () => {
  it('uses only the approved immutable PostgreSQL 17 base', async () => {
    await expect(validateImageContext(imageContext)).resolves.toBeUndefined();
    expect(await readFile(join(imageContext, '.dockerignore'), 'utf8')).toBe('*\n!Dockerfile\n');
  });

  it.each([
    ['PGDATA cluster state', 'var/lib/postgresql/data/PG_VERSION', '17\n'],
    ['automatic initialization SQL', 'docker-entrypoint-initdb.d/001-init.sql', 'SELECT 1;\n'],
  ])('rejects %s added to the build context', async (_name, path, contents) => {
    const root = await mkdtemp(join(tmpdir(), 'agentdb-postgres-context-'));
    scratch.add(root);
    await writeFile(join(root, 'Dockerfile'), `FROM ${postgresDigest}\n`);
    await writeFile(join(root, '.dockerignore'), '*\n!Dockerfile\n');
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), contents);

    await expect(validateImageContext(root)).rejects.toThrow(/forbidden artifacts/);
  });
});
