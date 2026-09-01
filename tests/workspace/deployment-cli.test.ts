import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  AGENTDB_VERSION,
  runCli,
  type CliStreams,
  type ModeHandlers,
} from '../../packages/deployment/src/cli.ts';
import { coreMigratorConfig } from '../../packages/deployment/src/config.ts';
import { assertCoreReady, verifyReleaseManifest } from '../../packages/deployment/src/verify.ts';

function harness() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const streams: CliStreams = {
    stdout: { write: (chunk) => stdout.push(chunk) },
    stderr: { write: (chunk) => stderr.push(chunk) },
  };
  const handlers: ModeHandlers = {
    api: vi.fn(),
    coordinator: vi.fn(),
    migrate: vi.fn(),
    verify: vi.fn(),
  };
  return { stdout, stderr, streams, handlers };
}

describe('agentdb deployment CLI', () => {
  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'prints the packaged version before dispatching %s',
    async (command) => {
      const test = harness();
      const events: string[] = [];
      test.streams.stdout.write = (chunk) => events.push(chunk);
      test.handlers[command] = vi.fn(() => events.push(command));

      expect(await runCli([command], test.handlers, test.streams)).toBe(0);
      expect(events).toEqual([`agentdb ${AGENTDB_VERSION}\n`, command]);
      expect(test.stderr).toEqual([]);
    },
  );

  it.each([[[]], [['unknown']], [['api', 'extra']]] as const)(
    'rejects missing, unknown, or excessive arguments without dispatch',
    async (argv) => {
      const test = harness();
      expect(await runCli(argv, test.handlers, test.streams)).toBe(2);
      expect(test.stderr.join('')).toBe('usage: agentdb <api|coordinator|migrate|verify>\n');
      expect(test.stdout).toEqual([]);
      expect(
        Object.values(test.handlers).every((handler) => !vi.mocked(handler).mock.calls.length),
      ).toBe(true);
    },
  );

  it('propagates migration failure as a redacted nonzero result', async () => {
    const test = harness();
    test.handlers.migrate = vi.fn(() => {
      throw new Error('postgres://agentdb_migrator:secret@db/agentdb failed');
    });
    expect(await runCli(['migrate'], test.handlers, test.streams)).toBe(1);
    expect(test.stderr.join('')).not.toContain('secret');
  });

  it('fails before connecting when required runtime configuration is missing', () => {
    expect(() => coreMigratorConfig({})).toThrow(
      'missing required runtime configuration: AGENTDB_PASSWORD_agentdb_migrator',
    );
  });

  it('rejects release metadata that differs from packaged constants', async () => {
    const root = await mkdtemp(join(tmpdir(), 'agentdb-release-'));
    await mkdir(join(root, 'docs'));
    await writeFile(join(root, 'docs', 'release-manifest.json'), '{}');
    await expect(verifyReleaseManifest(root)).rejects.toThrow('release metadata is inconsistent');
  });

  it('rejects pending core migrations', () => {
    expect(() => assertCoreReady({ pending: [{}] })).toThrow('core migrations are pending');
    expect(() => assertCoreReady({ pending: [] })).not.toThrow();
  });
});
