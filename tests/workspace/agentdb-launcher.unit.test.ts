import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveStackNames, stackLabels } from '@agentdb/deployment';
import {
  adoptedResources,
  adoptionOverride,
  cleanupByLabels,
  composeArgs,
  composeEnvironment,
  ensureEnv,
  migrateLegacyEnvText,
  readEnvFile,
  readEnvText,
} from '../../scripts/agentdb.mjs';
import { checkNamingRules, renderNamingRules } from '../../scripts/generate-naming.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const scratch: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'agentdb-launcher-'));
  scratch.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it('loads the PQ overlay after the base file for production only', () => {
  const files = (mode: string) => {
    const args = composeArgs(['config'], {
      AGENTDB_STACK: 'fixture',
      AGENTDB_DEPLOYMENT_MODE: mode,
    });
    return args.filter((_: string, i: number) => args[i - 1] === '-f');
  };
  const base = join(root, 'infra/compose/standalone.yaml');
  expect(files('test')).toEqual([base]);
  expect(files('production')).toEqual([base, join(root, 'infra/compose/pq.yaml')]);
});

// The shape `init --stable` wrote before T2144, with a neutral stack name.
const legacy = [
  '# old settings',
  'COMPOSE_PROJECT_NAME=oldstack',
  'AGENTDB_STABLE_CONTAINER_NAME=oldstack-container',
  'POSTGRES_USER=postgres',
  'POSTGRES_PASSWORD=0123456789abcdef0123456789abcdef',
  'POSTGRES_DB=agentdb',
  'POSTGRES_HOST_PORT=55432',
  'AGENTDB_DEPLOYMENT_MODE=test',
  'AGENTDB_PG_HOST=postgres',
  'AGENTDB_PASSWORD_agentdb_api=fedcba9876543210fedcba9876543210',
  'AGENTDB_COMPOSE_CREATED_AT=2026-10-01T08:00:00.000Z',
  'AGENTDB_PG_VOLUME=oldstack_pg_data',
  'AGENTDB_ARTIFACT_VOLUME=oldstack_artifact_data',
  'AGENTDB_PG_NETWORK=oldstack_local',
  '',
].join('\n');

describe('agentdb.env replaces .env.standalone', () => {
  it('keeps the stack, volumes, network, database and secrets of an existing install', () => {
    const migrated = readEnvText(migrateLegacyEnvText(legacy));
    expect(migrated).toMatchObject({
      AGENTDB_STACK: 'oldstack',
      AGENTDB_DATABASE: 'agentdb',
      AGENTDB_PURPOSE: 'install',
      AGENTDB_CREATED_AT: '2026-10-01T08:00:00.000Z',
      AGENTDB_DB_VOLUME: 'oldstack_pg_data',
      AGENTDB_ARTIFACTS_VOLUME: 'oldstack_artifact_data',
      AGENTDB_NETWORK: 'oldstack_local',
      AGENTDB_DB_HOST: 'postgres',
      POSTGRES_PASSWORD: '0123456789abcdef0123456789abcdef',
      AGENTDB_PASSWORD_agentdb_api: 'fedcba9876543210fedcba9876543210',
      POSTGRES_HOST_PORT: '55432',
    });
    for (const dropped of [
      'COMPOSE_PROJECT_NAME',
      'AGENTDB_STABLE_CONTAINER_NAME',
      'POSTGRES_DB',
      'AGENTDB_PG_HOST',
      'AGENTDB_PG_VOLUME',
      'AGENTDB_ARTIFACT_VOLUME',
      'AGENTDB_PG_NETWORK',
      'AGENTDB_COMPOSE_CREATED_AT',
    ]) {
      expect(migrated, dropped).not.toHaveProperty(dropped);
    }
    const names = resolveStackNames(migrated);
    expect(names.derived.AGENTDB_POSTGRES_DATABASE).toBe('agentdb');
    expect(names.derived.AGENTDB_DB_VOLUME).toBe('oldstack_pg_data');
    expect(names.derived.AGENTDB_DB_CONTAINER).toBe('oldstack-db-1');
    expect(names.derived.AGENTDB_MODULE_CONTROL_VOLUME).toBe('oldstack-module-control');
  });

  it('keeps the old default database agentdb when the old file did not set one', () => {
    const migrated = readEnvText(migrateLegacyEnvText(legacy.replace('POSTGRES_DB=agentdb\n', '')));
    expect(migrated['AGENTDB_DATABASE']).toBe('agentdb');
  });

  it('pins a hyphenated database of an existing install exactly', () => {
    const migrated = readEnvText(
      migrateLegacyEnvText(legacy.replace('POSTGRES_DB=agentdb', 'POSTGRES_DB=agentdb-trial')),
    );
    expect(resolveStackNames(migrated).derived.AGENTDB_POSTGRES_DATABASE).toBe('agentdb-trial');
  });

  it('stops with a clear message when the old file does not name the volumes', () => {
    expect(() =>
      migrateLegacyEnvText(legacy.replace('AGENTDB_PG_VOLUME=oldstack_pg_data\n', '')),
    ).toThrow(/does not name AGENTDB_PG_VOLUME\. Add the names the running stack uses/);
  });

  it('migrates .env.standalone on init and keeps agentdb.env afterwards', () => {
    const dir = tempDir();
    const legacyPath = join(dir, '.env.standalone');
    const path = join(dir, 'agentdb.env');
    writeFileSync(legacyPath, legacy);
    ensureEnv({ path, legacyPath });
    expect(readEnvFile(path)['AGENTDB_STACK']).toBe('oldstack');
    const written = readFileSync(path, 'utf8');
    ensureEnv({ path, legacyPath });
    expect(readFileSync(path, 'utf8')).toBe(written);
    expect(readFileSync(legacyPath, 'utf8')).toBe(legacy);
  });

  it('writes a new install with the standard names and fresh secrets', () => {
    const path = join(tempDir(), 'agentdb.env');
    ensureEnv({ path });
    const values = readEnvFile(path);
    expect(values['AGENTDB_STACK']).toBe('agentdb');
    expect(values['AGENTDB_DATABASE']).toBe('db');
    expect(values['AGENTDB_PURPOSE']).toBe('install');
    expect(values['AGENTDB_CREATED_AT']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(values['POSTGRES_PASSWORD']).toMatch(/^[0-9a-f]{32}$/);
    expect(readFileSync(path, 'utf8')).not.toMatch(/replace-me/);
  });

  it('writes a dedicated install for one agent', () => {
    const path = join(tempDir(), 'agentdb.env');
    ensureEnv({ path, stack: 'agentdb-invoice-processor', agent: 'invoice-processor' });
    const env = composeEnvironment({}, path);
    expect(env['AGENTDB_DB_CONTAINER']).toBe('agentdb-invoice-processor-db-1');
    expect(env['AGENTDB_AGENT']).toBe('invoice-processor');
    expect(env['AGENTDB_OWNER']).toBe('agentdb-invoice-processor');
    expect(env['AGENTDB_CLEANUP_PERMITTED']).toBe('false');
  });

  it('refuses a second database name for an existing settings file', () => {
    const path = join(tempDir(), 'agentdb.env');
    ensureEnv({ path });
    expect(() => ensureEnv({ path, database: 'other' })).toThrow(/different AGENTDB_DATABASE/);
    expect(existsSync(path)).toBe(true);
  });
});

describe('label cleanup', () => {
  const owner = 'agentdb-test-launcher-ab12';
  const createdAt = '2026-12-22T20:00:00.000Z';
  const labelsById: Record<string, Record<string, string> | null> = {
    disposable: stackLabels({ owner, purpose: 'test', createdAt }),
    // Docker filters should never return these; the second check must still refuse them.
    install: { ...stackLabels({ owner, purpose: 'install', createdAt }) },
    unlabelled: null,
  };

  function fakeDocker(calls: string[][]) {
    return async (_bin: string, args: string[]) => {
      calls.push(args);
      if (args[1] === 'ls')
        return { stdout: Object.keys(labelsById).join('\n'), stderr: '', code: 0 };
      if (args[1] === 'inspect' || args[0] === 'inspect') {
        const id = args.at(-1) ?? '';
        return { stdout: JSON.stringify(labelsById[id] ?? null), stderr: '', code: 0 };
      }
      return { stdout: '', stderr: '', code: 0 };
    };
  }

  it('removes only resources that carry every label of the disposable owner', async () => {
    const calls: string[][] = [];
    const removed = await cleanupByLabels({}, owner, { run: fakeDocker(calls) });
    expect(removed).toEqual(['container disposable', 'volume disposable', 'network disposable']);
    const removals = calls.filter((args) => args.includes('rm'));
    expect(removals.map((args) => args.at(-1))).toEqual(['disposable', 'disposable', 'disposable']);
    expect(calls.find((args) => args[0] === 'container' && args[1] === 'ls')).toContain('-a');
    const listing = calls.find((args) => args[1] === 'ls') ?? [];
    expect(listing).toEqual(
      expect.arrayContaining([
        'label=agentdb.repository=agent-db',
        `label=agentdb.owner=${owner}`,
        'label=agentdb.cleanup-permitted=true',
      ]),
    );
  });

  it('refuses an install stack as owner before calling Docker', async () => {
    for (const install of ['agentdb', 'agentdb-invoice-processor']) {
      const calls: string[][] = [];
      await expect(cleanupByLabels({}, install, { run: fakeDocker(calls) })).rejects.toThrow(
        /installs are never cleaned up by label/,
      );
      expect(calls).toEqual([]);
    }
  });
});

describe('existing volumes and networks are adopted, never recreated', () => {
  const env = composeEnvironment(
    { AGENTDB_STACK: 'oldstack', AGENTDB_DB_VOLUME: 'oldstack_pg_data' },
    join(tmpdir(), 'agentdb-launcher-missing.env'),
  );
  const ours = Object.fromEntries(
    Object.entries(
      stackLabels({
        owner: 'oldstack',
        purpose: 'install',
        createdAt: env['AGENTDB_CREATED_AT'] ?? '',
      }),
    ),
  );

  it('adopts a resource with other labels and leaves its own and missing ones', async () => {
    const existing: Record<string, Record<string, string> | null> = {
      oldstack_pg_data: { 'agentdb.purpose': 'standalone-runtime' },
      'oldstack-artifacts': ours,
      'oldstack-network': null,
    };
    const run = async (_bin: string, args: string[]) => {
      const name = args.at(-1) ?? '';
      if (!(name in existing)) throw new Error('No such volume');
      return { stdout: JSON.stringify(existing[name]), stderr: '', code: 0 };
    };
    const adopted = await adoptedResources(env, { run });
    expect(adopted).toEqual([
      { kind: 'volume', key: 'pg_data', name: 'oldstack_pg_data' },
      { kind: 'network', key: 'agentdb', name: 'oldstack-network' },
    ]);
    expect(adoptionOverride(adopted)).toBe(
      '# Generated by scripts/agentdb.mjs: existing resources adopted as they are.\n' +
        'volumes:\n  pg_data:\n    name: "oldstack_pg_data"\n    external: true\n    labels: !reset {}\n' +
        'networks:\n  agentdb:\n    name: "oldstack-network"\n    external: true\n    labels: !reset {}\n    driver: !reset\n',
    );
  });
});

describe('compose files take every name from the launcher', () => {
  const files = [
    'infra/compose/standalone.yaml',
    'infra/compose/compose.yaml',
    'infra/compose/compose.spike.yaml',
    'tests/fixtures/compose/s3-test-server.yaml',
  ];

  for (const file of files) {
    it(`${file} has no name fallback`, () => {
      const text = readFileSync(join(root, file), 'utf8');
      const lines = text
        .split(/\r?\n/)
        .filter((line) => /^\s*(name|container_name|agentdb\.[a-z-]+):\s/.test(line));
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        if (/agentdb\.repository: agent-db$/.test(line)) continue;
        expect(line, file).toMatch(/\$\{AGENTDB_[A-Z_]+:?\?[^}]+\}/);
        expect(line, file).not.toMatch(/:-/);
      }
      expect(text).not.toMatch(/h[n]db/i);
    });
  }

  it('derives the standalone images from the image tag', () => {
    const text = readFileSync(join(root, 'infra/compose/standalone.yaml'), 'utf8');
    const images = [...text.matchAll(/^\s+image: (.+)$/gm)].map((match) => match[1]);
    expect(new Set(images)).toEqual(
      new Set([
        '${AGENTDB_DB_IMAGE:?start the stack with node scripts/agentdb.mjs}',
        '${AGENTDB_SERVICE_IMAGE:?start the stack with node scripts/agentdb.mjs}',
      ]),
    );
  });
});

describe('exported naming rules', () => {
  it('match the naming module', () => {
    expect(() => checkNamingRules(root)).not.toThrow();
    expect(JSON.parse(renderNamingRules())).toMatchObject({ version: 1, product: 'agentdb' });
  });
});
