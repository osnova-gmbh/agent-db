import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deployment = vi.hoisted(() => {
  const configured = { state: 'configured', run: async () => undefined };
  return {
    assertValidDeploymentConfig: vi.fn((loaded: unknown) => loaded),
    composeApi: vi.fn(() => configured),
    composeCoordinator: vi.fn(() => configured),
    composeMigrator: vi.fn(() => configured),
    composeVerifier: vi.fn(() => configured),
    loadDeploymentConfig: vi.fn(() => ({})),
  };
});
const runProcessShell = vi.hoisted(() => vi.fn(async () => undefined));
const buildApiRuntime = vi.hoisted(() => vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })));
const buildCoordinatorRuntime = vi.hoisted(() => vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })));

vi.mock('@agentdb/deployment', () => deployment);
vi.mock('@agentdb/platform-runtime', () => ({ runProcessShell }));
vi.mock('../../services/agentdb/src/wiring/api-runtime.ts', () => ({ buildApiRuntime }));
vi.mock('../../services/agentdb/src/wiring/coordinator-runtime.ts', () => ({
  buildCoordinatorRuntime,
}));

const USAGE = 'usage: agentdb <api|coordinator|migrate|verify>\n';
const originalArgv = process.argv;
const originalExitCode = process.exitCode;
let stderr: string[];

async function runBin(...args: string[]): Promise<void> {
  process.argv = ['node', 'agentdb', ...args];
  vi.resetModules();
  await import('../../services/agentdb/src/bin.ts');
  // main() is async and the entry point does not expose its promise: let its microtasks settle.
  await vi.waitFor(() => undefined);
  await new Promise((resolve) => setImmediate(resolve));
}

function expectNoCompose(): void {
  for (const fn of Object.values(deployment)) expect(fn).not.toHaveBeenCalled();
  expect(runProcessShell).not.toHaveBeenCalled();
}

describe('agentdb service CLI argument parsing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.exitCode = undefined;
    stderr = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    process.argv = originalArgv;
    process.exitCode = originalExitCode;
  });

  const rejected: Array<[string, string[]]> = [
    ['no argument', []],
    ['two arguments', ['api', 'extra']],
    ['three arguments', ['api', 'migrate', 'verify']],
    ['an unknown mode', ['bogus']],
    ['an empty string', ['']],
    ['toString', ['toString']],
    ['constructor', ['constructor']],
    ['__proto__', ['__proto__']],
    ['hasOwnProperty', ['hasOwnProperty']],
  ];

  it.each(rejected)('rejects %s with usage and no composition', async (_name, args) => {
    await runBin(...args);
    expect(stderr).toEqual([USAGE]);
    expect(process.exitCode).toBe(1);
    expectNoCompose();
  });

  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'dispatches %s with its own scope',
    async (mode) => {
      await runBin(mode);
      expect(stderr).toEqual([]);
      expect(process.exitCode).toBeUndefined();
      expect(deployment.loadDeploymentConfig).toHaveBeenCalledWith({ scope: mode });
      const compose = {
        api: deployment.composeApi,
        coordinator: deployment.composeCoordinator,
        migrate: deployment.composeMigrator,
        verify: deployment.composeVerifier,
      }[mode];
      await vi.waitFor(() => expect(compose).toHaveBeenCalledTimes(1));
      if (mode === 'api' || mode === 'coordinator') {
        await vi.waitFor(() => expect(runProcessShell).toHaveBeenCalledTimes(1));
      }
    },
  );
});
