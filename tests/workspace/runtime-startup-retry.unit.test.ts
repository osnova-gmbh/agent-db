import type { PoolClient, PoolConfig } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRuntimePools } from '../../packages/platform-runtime/src/index.ts';

const env = {
  AGENTDB_PASSWORD_agentdb_api: 'fixture-only',
  AGENTDB_PASSWORD_agentdb_queue_api: 'fixture-only',
};
function fixture(failures: unknown[], queueFailures: unknown[] = [], retry = true) {
  const calls: string[] = [],
    ends: string[] = [],
    constructed: string[] = [];
  const onRetry = vi.fn();
  class FakePool {
    readonly role: string;
    constructor(config: PoolConfig) {
      this.role = String(config.user);
      constructed.push(this.role);
    }
    async connect(): Promise<PoolClient> {
      calls.push(this.role);
      const errors = this.role === 'agentdb_api' ? failures : queueFailures;
      if (errors.length) throw errors.shift();
      return { release: vi.fn() } as unknown as PoolClient;
    }
    async end() {
      ends.push(this.role);
    }
    async query() {
      return { rows: [] };
    }
  }
  const pools = createRuntimePools({
    service: 'api',
    env,
    PoolClass: FakePool,
    retryInitialConnection: retry,
    onInitialConnectionRetry: onRetry,
  });
  return { pools, calls, ends, constructed, onRetry };
}
const coded = (code: string) => Object.assign(new Error('private server detail'), { code });
afterEach(() => {
  vi.useRealTimers();
});

describe('opt-in initial database availability wait', () => {
  it.each([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
    '57P01',
    '57P02',
    '57P03',
    '53300',
    '08001',
    '08006',
  ])('recovers %s in the same pools without exposing error details', async (code) => {
    vi.useFakeTimers();
    const f = fixture([coded(code)]);
    const pending = f.pools.connect();
    await vi.advanceTimersByTimeAsync(999);
    expect(f.calls).toHaveLength(1);
    expect(f.ends).toEqual([]);
    expect(f.onRetry).toHaveBeenCalledWith();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(f.constructed).toHaveLength(2);
    expect(f.calls).toHaveLength(3);
    await f.pools.close();
    expect(f.ends).toHaveLength(2);
  });
  it.each([
    'Connection terminated due to connection timeout',
    'timeout exceeded when trying to connect',
  ])('recognizes only the pinned pg-pool timeout: %s', async (message) => {
    vi.useFakeTimers();
    const f = fixture([new Error(message)]);
    const pending = f.pools.connect();
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(f.onRetry).toHaveBeenCalledOnce();
    await f.pools.close();
  });
  it.each([
    coded('28P01'),
    coded('28000'),
    coded('3D000'),
    coded('ENOTFOUND'),
    new Error('unknown failure'),
    Object.assign(new Error('Connection terminated due to connection timeout'), { code: '28P01' }),
    new AggregateError([coded('ECONNREFUSED'), coded('28P01')]),
    Object.assign(new AggregateError([coded('ECONNREFUSED'), coded('28P01')]), {
      code: 'ECONNREFUSED',
    }),
  ])('fails closed for authentication, configuration or unknown errors', async (error) => {
    const f = fixture([error]);
    await expect(f.pools.connect()).rejects.toThrow('runtime pool connection failed');
    expect(f.onRetry).not.toHaveBeenCalled();
    expect(f.ends).toHaveLength(2);
  });
  it('retries an entirely transient aggregate and the second role connection', async () => {
    vi.useFakeTimers();
    const f = fixture(
      [new AggregateError([coded('ECONNREFUSED'), coded('ENETUNREACH')])],
      [coded('57P03')],
    );
    const pending = f.pools.connect();
    await vi.advanceTimersByTimeAsync(3000);
    await pending;
    expect(f.onRetry).toHaveBeenCalledTimes(2);
    expect(f.constructed).toHaveLength(2);
    await f.pools.close();
  });
  it('caps retry delay and cancels shutdown without another connection', async () => {
    vi.useFakeTimers();
    const f = fixture(Array.from({ length: 8 }, () => coded('ECONNREFUSED')));
    const pending = expect(f.pools.connect()).rejects.toThrow('runtime pool connection failed');
    await vi.advanceTimersByTimeAsync(25000);
    expect(f.onRetry).toHaveBeenCalledTimes(6);
    const before = f.calls.length;
    await f.pools.close();
    await pending;
    await vi.advanceTimersByTimeAsync(60000);
    expect(f.calls).toHaveLength(before);
    expect(f.ends).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('does not reconnect when shutdown races a resolved retry timer', async () => {
    vi.useFakeTimers();
    const f = fixture([coded('ECONNREFUSED')]);
    const pending = expect(f.pools.connect()).rejects.toThrow('runtime pool connection failed');
    await vi.advanceTimersByTimeAsync(0);
    expect(f.calls).toHaveLength(1);
    // Resolve the timer without flushing its awaiting continuation, then close.
    vi.advanceTimersByTime(1000);
    await f.pools.close();
    await pending;
    expect(f.calls).toHaveLength(1);
    expect(f.ends).toHaveLength(2);
  });
  it('does not alter default startup behavior or reconnect after a successful startup', async () => {
    const original = fixture([coded('ECONNREFUSED')], [], false);
    await expect(original.pools.connect()).rejects.toThrow('runtime pool connection failed');
    expect(original.onRetry).not.toHaveBeenCalled();
    const later: unknown[] = [];
    const f = fixture(later);
    await f.pools.connect();
    later.push(coded('ECONNREFUSED'));
    await expect(f.pools.connect()).rejects.toThrow('runtime pool connection failed');
    expect(f.onRetry).not.toHaveBeenCalled();
  });
  it('validates missing credentials before any retry can begin', () => {
    expect(() =>
      createRuntimePools({ service: 'api', env: {}, retryInitialConnection: true }),
    ).toThrow('missing required runtime credential');
  });
});
