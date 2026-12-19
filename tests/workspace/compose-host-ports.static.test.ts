import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  COMPOSE_UP_ARGS,
  composeArgs,
  composePaths,
  composeQuery,
  composeReset,
  composeStopService,
  composeUp,
} from '../../scripts/compose.mjs';
import {
  assertUniqueHostPorts,
  collectIsolatedComposeHostPorts,
  extractComposePublishPorts,
  extractIsolatedTestHostPorts,
} from '../../scripts/collect-compose-host-ports.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('compose host port isolation', () => {
  it('parses compose publish defaults and isolated test assignments', () => {
    expect(
      extractComposePublishPorts("      - '127.0.0.1:${POSTGRES_HOST_PORT:-55432}:5432'\n"),
    ).toEqual([55432]);
    expect(
      extractIsolatedTestHostPorts(
        "await composeUp({ paths, env });\n    POSTGRES_HOST_PORT: '55434',\n",
      ),
    ).toEqual([55434]);
    expect(
      extractIsolatedTestHostPorts(
        'const port = 55440;\n    POSTGRES_HOST_PORT: String(port),\n    await composeUp({ paths, env });\n',
      ),
    ).toEqual([55440]);
    expect(extractIsolatedTestHostPorts("POSTGRES_HOST_PORT: '55434'")).toEqual([]);
  });

  it('rejects two isolated projects that share a host port', () => {
    expect(() =>
      assertUniqueHostPorts([
        { file: 'tests/a.test.ts', port: 55434 },
        { file: 'tests/b.test.ts', port: 55434 },
      ]),
    ).toThrow(/55434/);
  });

  it('preserves generated proof copies while still rejecting source collisions', async () => {
    const fixtureRoot = await mkdtemp(join(tmpdir(), 'agentdb-compose-port-scan-'));
    const composeRoot = join(fixtureRoot, 'infra', 'compose');
    const generated = join(composeRoot, '.compose.p0-0123456789.yaml');
    const source = "ports:\n  - '127.0.0.1:${POSTGRES_HOST_PORT:-55432}:5432'\n";
    try {
      await mkdir(composeRoot, { recursive: true });
      await mkdir(join(fixtureRoot, 'tests'));
      await writeFile(join(composeRoot, 'compose.yaml'), source);
      await writeFile(generated, source);
      expect(await collectIsolatedComposeHostPorts(fixtureRoot)).toEqual([
        { file: 'infra/compose/compose.yaml', port: 55432 },
      ]);
      expect(await readFile(generated, 'utf8')).toBe(source);
      await writeFile(join(composeRoot, 'another.yaml'), source);
      const collisions = await collectIsolatedComposeHostPorts(fixtureRoot);
      expect(() => assertUniqueHostPorts(collisions)).toThrow(/55432/);
    } finally {
      await rm(fixtureRoot, { recursive: true, force: true });
    }
  });

  it('keeps committed isolated compose host ports unique', async () => {
    const entries = await collectIsolatedComposeHostPorts(repoRoot);
    expect(entries.length).toBeGreaterThan(3);
    expect(() => assertUniqueHostPorts(entries)).not.toThrow();
  });
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function fakeDocker(): {
  log: string;
  paths: ReturnType<typeof composePaths>;
  env: NodeJS.ProcessEnv;
} {
  const dir = mkdtempSync(join(tmpdir(), 'compose-up-'));
  dirs.push(dir);
  const log = join(dir, 'calls.log');
  const bin = join(dir, 'docker');
  writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nexit 0\n`);
  chmodSync(bin, 0o755);
  const root = join(dir, 'root');
  const paths = composePaths(root);
  mkdirSync(paths.composeDir, { recursive: true });
  writeFileSync(paths.envFile, 'POSTGRES_USER=u\n');
  const env = { ...process.env, AGENTDB_DOCKER_BIN: bin } as NodeJS.ProcessEnv;
  delete env.AGENTDB_COMPOSE_PROJECT;
  delete env.AGENTDB_TEST_COMPOSE_OVERRIDE_FILE;
  return { log, paths, env };
}

describe('compose argument builders', () => {
  const paths = composePaths('/repo');
  const env = {} as NodeJS.ProcessEnv;
  const base = ['compose', '--env-file', paths.envFile, '-f', paths.composeFile];

  it('up builds, waits, and always rebuilds locally', () => {
    expect(COMPOSE_UP_ARGS).toEqual(['up', '-d', '--wait', '--build']);
    expect(composeArgs(paths, COMPOSE_UP_ARGS, env)).toEqual([
      ...base,
      'up',
      '-d',
      '--wait',
      '--build',
    ]);
    expect(COMPOSE_UP_ARGS).not.toContain('--no-cache');
    expect(COMPOSE_UP_ARGS).not.toContain('--pull');
  });

  it('keeps config, stop and down argument shapes unchanged', () => {
    expect(composeArgs(paths, ['config'], env)).toEqual([...base, 'config']);
    expect(composeArgs(paths, ['stop', '-t', '0', 'postgres'], env)).toEqual([
      ...base,
      'stop',
      '-t',
      '0',
      'postgres',
    ]);
  });
});

describe('compose commands with a stubbed docker binary', () => {
  it('composeUp passes --build; stop, query and reset arguments are unchanged', async () => {
    const { log, paths, env } = fakeDocker();
    const prefix = `compose --env-file ${paths.envFile} -f ${paths.composeFile}`;
    await composeUp({ paths, env });
    await composeStopService('postgres', { paths, env });
    await composeQuery('SELECT 1', { paths, env, user: 'u', database: 'd' });
    await composeReset({ paths, env }).catch(() => undefined);
    const lines = readFileSync(log, 'utf8').split('\n').filter(Boolean);
    expect(lines).toContain(`${prefix} up -d --wait --build`);
    expect(lines).toContain(`${prefix} stop -t 0 postgres`);
    expect(lines).toContain(
      `${prefix} exec -T postgres psql -U u -d d -v ON_ERROR_STOP=1 -c SELECT 1`,
    );
    expect(lines).toContain(`${prefix} down -v --remove-orphans`);
    expect(lines.some((l) => l.includes('--no-cache') || l.includes('pull'))).toBe(false);
  });
});
