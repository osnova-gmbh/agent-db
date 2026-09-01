import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { dispatch, USAGE, type ModeHandlers } from '../../packages/deployment/src/cli.ts';
import { runMigrations } from '../../packages/deployment/src/migrate.ts';
import { runVerification, type ReadonlyClient } from '../../packages/deployment/src/verify.ts';
import { discoverCoreMigrations } from '../../packages/db-core/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('agentdb deployment dispatcher', () => {
  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'prints the canonical version and selects only %s',
    async (command) => {
      const modes: ModeHandlers = {
        api: vi.fn(),
        coordinator: vi.fn(),
        migrate: vi.fn(),
        verify: vi.fn(),
      };
      let output = '';
      await dispatch([command], modes, { write: (chunk) => (output += chunk) });
      expect(output).toBe(`agentdb ${RELEASE_MANIFEST.api.version}\n`);
      expect(modes[command]).toHaveBeenCalledOnce();
      expect(
        Object.values(modes).filter((handler) => vi.mocked(handler).mock.calls.length),
      ).toEqual([modes[command]]);
    },
  );

  it.each([[[]], [['unknown']], [['api', 'verify']]])(
    'rejects invalid argv without work',
    async (argv) => {
      const noWork = vi.fn();
      const modes = Object.fromEntries(
        ['api', 'coordinator', 'migrate', 'verify'].map((mode) => [mode, noWork]),
      ) as ModeHandlers;
      await expect(dispatch(argv, modes)).rejects.toThrow(USAGE.trim());
      expect(noWork).not.toHaveBeenCalled();
    },
  );
});

describe('deployment verification', () => {
  it('uses only read-only checks and accepts matching packaged and database state', async () => {
    const migrations = discoverCoreMigrations(root);
    const queries: string[] = [];
    const client: ReadonlyClient = {
      connect: vi.fn(async () => undefined),
      end: vi.fn(async () => undefined),
      query: vi.fn(async (sql) => {
        queries.push(sql);
        if (sql.includes('schema_migrations')) {
          return { rows: migrations.map(({ identity, digest }) => ({ identity, digest })) };
        }
        if (sql.includes('pgboss.version')) return { rows: [{ version: 37 }] };
        return { rows: [{ version: '170005' }] };
      }),
    };
    await runVerification(
      {
        AGENTDB_ROOT: root,
        AGENTDB_PASSWORD_agentdb_migrator: 'core',
        AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue',
      },
      { createClient: () => client, readManifest: (path) => readFile(path, 'utf8') },
    );
    expect(queries).toHaveLength(3);
    expect(queries.join(' ')).not.toMatch(/\b(CREATE|ALTER|INSERT|UPDATE|DELETE|LOCK)\b/i);
    expect(client.end).toHaveBeenCalledTimes(2);
  });

  it('fails closed on migration, queue, PostgreSQL, or packaged metadata mismatch', async () => {
    const manifest = JSON.stringify(RELEASE_MANIFEST);
    const scenarios = [
      [{ rows: [] }, { rows: [{ version: 37 }] }, { rows: [{ version: '170000' }] }],
      [
        {
          rows: discoverCoreMigrations(root).map(({ identity, digest }) => ({ identity, digest })),
        },
        { rows: [{ version: 36 }] },
        { rows: [{ version: '170000' }] },
      ],
      [
        {
          rows: discoverCoreMigrations(root).map(({ identity, digest }) => ({ identity, digest })),
        },
        { rows: [{ version: 37 }] },
        { rows: [{ version: '160000' }] },
      ],
    ];
    for (const results of scenarios) {
      const client: ReadonlyClient = {
        connect: async () => undefined,
        end: async () => undefined,
        query: vi.fn().mockImplementation(async () => results.shift()!),
      };
      await expect(
        runVerification(
          {
            AGENTDB_ROOT: root,
            AGENTDB_PASSWORD_agentdb_migrator: 'core',
            AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue',
          },
          { createClient: () => client, readManifest: async () => manifest },
        ),
      ).rejects.toThrow();
    }
    await expect(
      runVerification(
        {
          AGENTDB_ROOT: root,
          AGENTDB_PASSWORD_agentdb_migrator: 'core',
          AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue',
        },
        { createClient: () => ({}) as ReadonlyClient, readManifest: async () => '{}' },
      ),
    ).rejects.toThrow(/metadata mismatch/);
  });
});

describe('deployment migration orchestration', () => {
  const env = {
    AGENTDB_ROOT: root,
    AGENTDB_PASSWORD_agentdb_migrator: 'core',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue',
  };

  it('runs core before queue and completes as one-shot work', async () => {
    const order: string[] = [];
    await runMigrations(env, {
      runCore: vi.fn(async () => {
        order.push('core');
        return { applied: [], verified: [], pending: [] };
      }),
      installQueue: vi.fn(async () => {
        order.push('queue');
        return { schemaVersion: 37 };
      }),
    });
    expect(order).toEqual(['core', 'queue']);
  });

  it('propagates failure and does not start the next boundary', async () => {
    const installQueue = vi.fn();
    await expect(
      runMigrations(env, {
        runCore: vi.fn(async () => {
          throw new Error('core failed');
        }),
        installQueue,
      }),
    ).rejects.toThrow('core failed');
    expect(installQueue).not.toHaveBeenCalled();
  });
});

describe('production image definition', () => {
  it('pins Node 22, compiled entrypoint, production deploy, and immutable packaged inputs', async () => {
    const dockerfile = await readFile(new URL('../../Dockerfile', import.meta.url), 'utf8');
    expect(dockerfile.match(/FROM node:22-bookworm-slim/g)).toHaveLength(2);
    expect(dockerfile).toMatch(/deploy --prod --legacy/);
    expect(dockerfile).toContain('ENTRYPOINT ["agentdb"]');
    expect(dockerfile).toContain('/workspace/migrations');
    expect(dockerfile).toContain('release-manifest.json');
    expect(dockerfile).not.toMatch(/postgres(?:ql)?\/data/i);
  });
});
