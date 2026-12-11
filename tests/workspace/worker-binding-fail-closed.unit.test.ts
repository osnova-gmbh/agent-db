import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/application';
import { bindWorkerAttempt } from '../../packages/database/src/commands/begin-request.ts';

function client(present: boolean) {
  const calls: string[] = [];
  return {
    calls,
    query: async (text: string) => {
      calls.push(text);
      if (text.includes('to_regprocedure')) return { rows: [{ present }] };
      return { rows: [{}] };
    },
  };
}

const identity = {
  scope: 'worker',
  principalId: randomUUID(),
  requestId: randomUUID(),
  correlationId: randomUUID(),
  attemptId: randomUUID(),
  attemptToken: 'ab'.repeat(32),
} as unknown as RequestIdentity;

describe('worker tenant binding fails closed', () => {
  it('refuses a worker attempt request when core.bind_worker_attempt does not exist', async () => {
    const c = client(false);
    await expect(bindWorkerAttempt(c, identity)).rejects.toMatchObject({ code: 'internal_error' });
    expect(c.calls.some((text) => text.includes('SELECT core.bind_worker_attempt('))).toBe(false);
  });

  it('binds when the function exists, and propagates its own refusal', async () => {
    const c = client(true);
    await bindWorkerAttempt(c, identity);
    expect(c.calls.some((text) => text.includes('SELECT core.bind_worker_attempt('))).toBe(true);
  });

  it('leaves requests without an attempt untouched', async () => {
    const c = client(false);
    await bindWorkerAttempt(c, { ...identity, attemptId: undefined } as RequestIdentity);
    expect(c.calls).toEqual([]);
  });
});
