import pg from 'pg';
import { expect } from 'vitest';
import type { QueryWaitStack } from './query-wait-stack.helpers.ts';

export interface ReplayOutcome {
  value?: unknown;
  errorCode?: string;
}

export interface ReplayBarrierProof {
  blockedBeforeChange: number;
  changeCommittedBeforeRelease: true;
  outcomes: ReplayOutcome[];
}

export async function runReplayBarrier(input: {
  stack: QueryWaitStack;
  lockText: string;
  calls: (() => Promise<unknown>)[];
  change: () => Promise<void>;
}): Promise<ReplayBarrierProof> {
  const holder = new pg.Client({ ...input.stack.apiConnection, user: 'agentdb_migrator' });
  await holder.connect();
  let pending: Promise<ReplayOutcome>[] = [];
  try {
    await holder.query('SET ROLE agentdb_owner');
    await holder.query('BEGIN');
    await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,172))', [input.lockText]);
    const holderPid = (await holder.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'))
      .rows[0]!.pid;
    pending = input.calls.map((call) =>
      call().then(
        (value) => ({ value }),
        (error: unknown) => ({ errorCode: String((error as { code?: unknown }).code) }),
      ),
    );
    let blocked = 0;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const result = await input.stack.ownerQuery(
        `SELECT count(*)::int AS n FROM pg_locks waiter JOIN pg_locks holder
         ON waiter.database=holder.database AND waiter.classid=holder.classid
         AND waiter.objid=holder.objid AND waiter.objsubid=holder.objsubid
         WHERE holder.pid=$1 AND holder.locktype='advisory' AND holder.granted
         AND waiter.locktype='advisory' AND NOT waiter.granted`,
        [holderPid],
      );
      blocked = Number(result.rows[0]['n']);
      if (blocked === input.calls.length) break;
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    expect(blocked, 'Every caller must wait for the held exact request key').toBe(
      input.calls.length,
    );
    await input.change();
    await holder.query('COMMIT');
    return {
      blockedBeforeChange: blocked,
      changeCommittedBeforeRelease: true,
      outcomes: await Promise.all(pending),
    };
  } finally {
    await holder.query('ROLLBACK');
    await holder.end();
    await Promise.all(pending);
  }
}
