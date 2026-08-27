import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { dockerBin, preflightDocker, runCommand } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const dockerfile = join(repoRoot, 'infra', 'postgres', 'Dockerfile');
const resources = new Set<{ kind: 'container' | 'image' | 'volume'; name: string }>();
const scratch = new Set<string>();

async function docker(args: string[], timeoutMs = 180_000) {
  return runCommand(dockerBin(), args, { cwd: repoRoot, timeoutMs });
}

async function removeResource(kind: 'container' | 'image' | 'volume', name: string) {
  const command = kind === 'container' ? ['rm', '-f', '-v', name] : [kind, 'rm', '-f', name];
  await docker(command, 30_000).catch(() => undefined);
}

async function createVolume(prefix: string) {
  const name = `${prefix}-${randomUUID()}`;
  await docker(['volume', 'create', name]);
  resources.add({ kind: 'volume', name });
  return name;
}

async function startPostgres(image: string, volume: string) {
  const name = `agentdb-postgres-${randomUUID()}`;
  await docker([
    'run',
    '--detach',
    '--name',
    name,
    '--mount',
    `type=volume,src=${volume},dst=/var/lib/postgresql/data`,
    '--env',
    'POSTGRES_USER=agentdb_test',
    '--env',
    'POSTGRES_PASSWORD=agentdb_test',
    '--env',
    'POSTGRES_DB=agentdb_test',
    image,
  ]);
  resources.add({ kind: 'container', name });

  let lastError: unknown;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await docker(['exec', name, 'pg_isready', '-U', 'agentdb_test', '-d', 'agentdb_test'], 5_000);
      return name;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  throw lastError;
}

async function query(container: string, sql: string) {
  const result = await docker([
    'exec',
    container,
    'psql',
    '-U',
    'agentdb_test',
    '-d',
    'agentdb_test',
    '-v',
    'ON_ERROR_STOP=1',
    '-Atqc',
    sql,
  ]);
  return result.stdout.trim();
}

afterEach(async () => {
  for (const resource of [...resources].reverse()) {
    await removeResource(resource.kind, resource.name);
  }
  resources.clear();
  for (const dir of scratch) await rm(dir, { recursive: true, force: true });
  scratch.clear();
});

describe('deployment PostgreSQL image', () => {
  it('contains no cluster state and initializes only in replaceable external volumes', async () => {
    await preflightDocker();
    expect(await readFile(dockerfile, 'utf8')).toMatch(
      /^FROM postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449$/m,
    );

    const image = `agentdb-postgres-test:${randomUUID()}`;
    resources.add({ kind: 'image', name: image });
    await docker([
      'build',
      '--file',
      dockerfile,
      '--tag',
      image,
      join(repoRoot, 'infra', 'postgres'),
    ]);

    const inspectionContainer = `agentdb-postgres-inspect-${randomUUID()}`;
    await docker(['create', '--name', inspectionContainer, image]);
    resources.add({ kind: 'container', name: inspectionContainer });
    const inspectionDir = await mkdtemp(join(tmpdir(), 'agentdb-postgres-image-'));
    scratch.add(inspectionDir);
    await docker(['cp', `${inspectionContainer}:/var/lib/postgresql/data/.`, inspectionDir]);
    const dataEntries = await readdir(inspectionDir);
    expect(dataEntries).not.toContain('PG_VERSION');
    expect(dataEntries).not.toContain('base');
    expect(dataEntries).not.toContain('global');

    const firstVolume = await createVolume('agentdb-postgres-first');
    const firstContainer = await startPostgres(image, firstVolume);
    expect(
      await query(firstContainer, "SELECT current_setting('server_version_num')::int / 10000;"),
    ).toBe('17');
    const applicationRelations =
      "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_toast' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f');";
    expect(await query(firstContainer, applicationRelations)).toBe('0');
    await query(
      firstContainer,
      'BEGIN; CREATE TABLE public.agentdb_image_smoke (id integer PRIMARY KEY); COMMIT;',
    );
    expect(await query(firstContainer, "SELECT to_regclass('public.agentdb_image_smoke');")).toBe(
      'agentdb_image_smoke',
    );

    await removeResource('container', firstContainer);
    resources.forEach((resource) => {
      if (resource.kind === 'container' && resource.name === firstContainer)
        resources.delete(resource);
    });
    await removeResource('volume', firstVolume);
    resources.forEach((resource) => {
      if (resource.kind === 'volume' && resource.name === firstVolume) resources.delete(resource);
    });

    const replacementVolume = await createVolume('agentdb-postgres-replacement');
    const replacementContainer = await startPostgres(image, replacementVolume);
    expect(
      await query(replacementContainer, "SELECT to_regclass('public.agentdb_image_smoke');"),
    ).toBe('');
  }, 240_000);
});
