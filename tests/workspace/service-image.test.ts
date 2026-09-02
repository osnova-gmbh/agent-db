import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AGENTDB_USAGE, AGENTDB_VERSION, runAgentDb } from '../../packages/deployment/src/cli.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const image = `agentdb-service-test:${process.pid}`;

describe('agentdb service dispatcher', () => {
  afterAll(() => vi.restoreAllMocks());

  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'reports the repository version for %s without dispatching',
    async (command) => {
      const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const handler = vi.fn(async () => undefined);
      const exitCode = await runAgentDb([command, '--version'], {
        api: handler,
        coordinator: handler,
        migrate: handler,
        verify: handler,
      });
      expect(exitCode).toBe(0);
      expect(handler).not.toHaveBeenCalled();
      expect(write).toHaveBeenLastCalledWith(`agentdb ${AGENTDB_VERSION}\n`);
      write.mockRestore();
    },
  );

  it.each([[[]], [['unknown']], [['api', '--bad']], [['api', '--version', 'extra']]])(
    'rejects invalid arguments with bounded usage: %j',
    async (argv) => {
      const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      expect(await runAgentDb(argv, stubHandlers())).toBe(2);
      expect(write).toHaveBeenLastCalledWith(AGENTDB_USAGE);
      write.mockRestore();
    },
  );

  it.each(['api', 'coordinator'] as const)(
    'awaits the long-running %s boundary',
    async (command) => {
      let release!: () => void;
      const longRunning = new Promise<void>((resolve) => {
        release = resolve;
      });
      const handler = vi.fn(() => longRunning);
      vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const run = runAgentDb([command], { ...stubHandlers(), [command]: handler });
      await Promise.resolve();
      expect(handler).toHaveBeenCalledOnce();
      let settled = false;
      void run.then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(settled).toBe(false);
      release();
      expect(await run).toBe(0);
    },
  );

  it.each(['migrate', 'verify'] as const)(
    'awaits the one-shot %s boundary and propagates its status',
    async (command) => {
      const handler = vi.fn(async () => {
        process.exitCode = 7;
      });
      vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      expect(await runAgentDb([command], { ...stubHandlers(), [command]: handler })).toBe(7);
      expect(handler).toHaveBeenCalledOnce();
      process.exitCode = undefined;
    },
  );

  it('defines one Node 22 non-root image and deployment-owned entrypoint', async () => {
    const dockerfile = await readFile(join(root, 'infra/service/Dockerfile'), 'utf8');
    const deployment = JSON.parse(
      await readFile(join(root, 'packages/deployment/package.json'), 'utf8'),
    ) as { bin: Record<string, string> };
    expect(dockerfile).toMatch(/^FROM node:22-/m);
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('ENTRYPOINT ["agentdb"]');
    expect(deployment.bin).toEqual({ agentdb: './dist/cli.js' });
  });
});

function stubHandlers() {
  const done = async (): Promise<void> => undefined;
  return { api: done, coordinator: done, migrate: done, verify: done };
}

describe('built service image', () => {
  beforeAll(() => {
    execFileSync('docker', ['build', '-f', 'infra/service/Dockerfile', '-t', image, '.'], {
      cwd: root,
      stdio: 'inherit',
    });
  }, 180_000);

  afterAll(() => {
    execFileSync('docker', ['image', 'rm', '--force', image], { stdio: 'ignore' });
  });

  it('contains Node 22 and one entrypoint with all version paths', () => {
    expect(runDocker(['--entrypoint', 'node', image, '--version'])).toMatch(/^v22\./);
    const config = JSON.parse(
      execFileSync('docker', ['image', 'inspect', image, '--format', '{{json .Config}}'], {
        encoding: 'utf8',
      }),
    ) as { Entrypoint: string[] };
    expect(config.Entrypoint).toEqual(['agentdb']);
    for (const command of ['api', 'coordinator', 'migrate', 'verify']) {
      expect(runDocker([image, command, '--version'])).toBe(`agentdb ${AGENTDB_VERSION}\n`);
    }
  });

  it('rejects missing and unknown commands', () => {
    for (const args of [[], ['unknown']]) {
      expect(() => runDocker([image, ...args])).toThrow();
    }
  });
});

function runDocker(args: string[]): string {
  return execFileSync('docker', ['run', '--rm', ...args], { encoding: 'utf8' });
}
