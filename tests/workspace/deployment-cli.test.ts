import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { discoverCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  USAGE,
  runCli,
  type AgentDbMode,
  type CommandAdapters,
} from '../../packages/deployment/src/cli.ts';
import { composeMigrator } from '../../packages/deployment/src/migrate.ts';
import { composeVerifier } from '../../packages/deployment/src/verify.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const env = {
  AGENTDB_ROLE_CANARY: 'test-only',
  POSTGRES_HOST_PORT: '5432',
};

function harness() {
  const calls: AgentDbMode[] = [];
  const adapters = Object.fromEntries(
    (['api', 'coordinator', 'migrate', 'verify'] as const).map((mode) => [
      mode,
      async () => calls.push(mode),
    ]),
  ) as CommandAdapters;
  let stdout = '';
  let stderr = '';
  const streams = {
    stdout: { write: (value: string) => (stdout += value) },
    stderr: { write: (value: string) => (stderr += value) },
  };
  return { adapters, calls, streams, output: () => ({ stdout, stderr }) };
}

describe('agentdb deployment command', () => {
  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'prints the release version then dispatches only %s',
    async (mode) => {
      const test = harness();
      expect(await runCli([mode], test.adapters, test.streams)).toBe(0);
      expect(test.calls).toEqual([mode]);
      expect(test.output()).toEqual({ stdout: 'agentdb 0.0.0\n', stderr: '' });
    },
  );

  it.each([{ args: [] }, { args: ['unknown'] }, { args: ['api', 'extra'] }])(
    'rejects invalid arguments $args',
    async ({ args }) => {
      const test = harness();
      expect(await runCli(args, test.adapters, test.streams)).toBe(2);
      expect(test.calls).toEqual([]);
      expect(test.output()).toEqual({ stdout: '', stderr: `${USAGE}\n` });
    },
  );

  it('runs core before queue migration and stops on either failure', async () => {
    const order: string[] = [];
    const migrateCore = vi.fn(async () => order.push('core'));
    const migrateQueue = vi.fn(async () => order.push('queue'));
    await composeMigrator({ root, env, migrateCore, migrateQueue })();
    expect(order).toEqual(['core', 'queue']);

    migrateCore.mockRejectedValueOnce(new Error('core failed'));
    await expect(composeMigrator({ root, env, migrateCore, migrateQueue })()).rejects.toThrow(
      'core failed',
    );
    expect(migrateQueue).toHaveBeenCalledOnce();
  });

  it('verifies applied migrations and every pinned database release dimension', async () => {
    const migrations = discoverCoreMigrations(root);
    const core = vi.fn(async () =>
      migrations.map(({ identity, sequence, digest }) => ({ identity, sequence, digest })),
    );
    const release = vi.fn(async () => ({ postgresMajor: 17, queueSchema: 37 }));
    await composeVerifier({ root, env, core, release })();

    release.mockResolvedValueOnce({ postgresMajor: 17, queueSchema: 36 });
    await expect(composeVerifier({ root, env, core, release })()).rejects.toThrow(
      /release versions/,
    );
  });

  it('defines a Node 22 production image with the deployment executable and packaged data', async () => {
    const dockerfile = await readFile(join(root, 'Dockerfile'), 'utf8');
    expect(dockerfile.match(/^FROM node:22-/gm)).toHaveLength(2);
    expect(dockerfile).toContain('pnpm install --frozen-lockfile');
    expect(dockerfile).toContain('pnpm deploy --filter @agentdb/deployment --prod');
    expect(dockerfile).toContain(
      'COPY --from=build /workspace/migrations/core /app/migrations/core',
    );
    expect(dockerfile).toContain('ENTRYPOINT ["agentdb"]');
    expect(dockerfile).not.toMatch(/postgres(?:ql)?\/(?:data|17\/main)/i);
  });
});
