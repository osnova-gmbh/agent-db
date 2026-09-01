import { describe, expect, it, vi } from 'vitest';
import {
  AGENTDB_USAGE,
  AGENTDB_VERSION,
  runAgentDb,
  type AgentDbCommand,
  type CommandHandlers,
} from '@agentdb/deployment';

function fixture() {
  const stdout: string[] = [],
    stderr: string[] = [],
    calls: AgentDbCommand[] = [];
  const handlers = Object.fromEntries(
    (['api', 'coordinator', 'migrate', 'verify'] as const).map((command) => [
      command,
      vi.fn(async () => void calls.push(command)),
    ]),
  ) as CommandHandlers;
  return {
    stdout,
    stderr,
    calls,
    handlers,
    streams: {
      stdout: { write: (value: string) => void stdout.push(value) },
      stderr: { write: (value: string) => void stderr.push(value) },
    },
  };
}

describe('agentdb deployment dispatcher', () => {
  it.each(['api', 'coordinator', 'migrate', 'verify'] as const)(
    'prints packaged version before dispatching %s',
    async (command) => {
      const test = fixture();
      expect(await runAgentDb([command], test.streams, test.handlers)).toBe(0);
      expect(test.stdout).toEqual([`agentdb ${AGENTDB_VERSION}\n`]);
      expect(test.calls).toEqual([command]);
      expect(test.stderr).toEqual([]);
    },
  );

  it.each([[[]], [['unknown']], [['api', 'extra']]])(
    'rejects invalid arguments without dispatch',
    async (argv) => {
      const test = fixture();
      expect(await runAgentDb(argv, test.streams, test.handlers)).toBe(2);
      expect(test.stdout).toEqual([]);
      expect(test.stderr).toEqual([`${AGENTDB_USAGE}\n`]);
      expect(test.calls).toEqual([]);
    },
  );

  it('turns a mode failure into a nonzero result after version output', async () => {
    const test = fixture();
    test.handlers.migrate = vi.fn(async () => {
      throw new Error('migration rejected');
    });
    expect(await runAgentDb(['migrate'], test.streams, test.handlers)).toBe(1);
    expect(test.stdout).toEqual([`agentdb ${AGENTDB_VERSION}\n`]);
    expect(test.stderr.join('')).toContain('migration rejected');
    expect(test.handlers.api).not.toHaveBeenCalled();
  });
});
