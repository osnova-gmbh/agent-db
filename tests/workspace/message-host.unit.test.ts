import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { startMessageDeliveryHost } from '../../services/coordinator/src/message-delivery-host.ts';

describe('installed message delivery host', () => {
  it('drains current short work without starting another claim on shutdown', async () => {
    let release!: () => void;
    let entered!: () => void;
    let calls = 0;
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: {
            scope: 'tenant',
            tenantId: 'tenant',
            principalId: 'agent',
            requestId: 'request',
            correlationId: 'correlation',
          },
          backend: {
            reconcile: async () => 0,
            runOne: async () => {
              calls++;
              entered();
              await blocked;
              return true;
            },
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 10,
      onError: (error) => {
        throw error;
      },
    });
    await ready;
    const stopped = host.stop();
    release();
    await stopped;
    expect(calls).toBe(1);
  });
  const identity = (principalId: string) => ({
    scope: 'tenant' as const,
    tenantId: 'tenant',
    principalId,
    requestId: 'request',
    correlationId: 'correlation',
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

  it('drains a busy principal without sleeping on idle principals', async () => {
    let waiting = 50;
    const idle = Array.from({ length: 4 }, (_, i) => ({
      identity: identity(`idle-${i}`),
      backend: { reconcile: async () => 0, runOne: async () => false },
    }));
    const host = startMessageDeliveryHost({
      registrations: [
        ...idle,
        {
          identity: identity('busy'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => (waiting > 0 ? (waiting--, true) : false),
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(waiting).toBe(0);
  });

  it('sleeps once a full round of principals finds no work', async () => {
    let calls = 0;
    const host = startMessageDeliveryHost({
      registrations: ['a', 'b', 'c'].map((name) => ({
        identity: identity(name),
        backend: {
          reconcile: async () => 0,
          runOne: async () => {
            calls++;
            return false;
          },
        },
      })),
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(calls).toBe(3);
  });

  it('sleeps after a failed claim without trying the next principal', async () => {
    let calls = 0;
    const errors: unknown[] = [];
    const host = startMessageDeliveryHost({
      registrations: ['a', 'b'].map((name) => ({
        identity: identity(name),
        backend: {
          reconcile: async () => 0,
          runOne: async () => {
            calls++;
            throw new Error('claim failed');
          },
        },
      })),
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => errors.push(error),
    });
    await settle();
    await host.stop();
    expect(calls).toBe(1);
    expect(errors).toHaveLength(1);
  });

  it('purges once per tenant at start, in batches until empty, never per delivery turn', async () => {
    const purged: string[] = [];
    let remaining = 250;
    let waiting = 30;
    const purgeRetention = async (who: { principalId: string }) => {
      purged.push(who.principalId);
      const removed = Math.min(100, remaining);
      remaining -= removed;
      return removed;
    };
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('busy'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => (waiting > 0 ? (waiting--, true) : false),
            purgeRetention,
          },
        },
        // Same tenant: the tenant-wide purge runs through one principal only.
        {
          identity: identity('same-tenant'),
          backend: { reconcile: async () => 0, runOne: async () => false, purgeRetention },
        },
        {
          identity: { ...identity('other-tenant'), tenantId: 'tenant-2' },
          backend: { reconcile: async () => 0, runOne: async () => false, purgeRetention },
        },
      ],
      concurrency: 2,
      pollIntervalMs: 60_000,
      retentionPurgeIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(waiting).toBe(0);
    // 250 rows: batches of 100, 100, 50, then an empty batch ends the pass for tenant 1.
    expect(purged).toEqual(['busy', 'busy', 'busy', 'busy', 'other-tenant']);
  });

  it('repeats the purge pass after the interval', async () => {
    let passes = 0;
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('a'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => false,
            purgeRetention: async () => (passes++, 0),
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      retentionPurgeIntervalMs: 20,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(passes).toBeGreaterThanOrEqual(3);
    expect(passes).toBeLessThan(10);
  });

  it('reports a failed purge and keeps delivering', async () => {
    const errors: unknown[] = [];
    let waiting = 5;
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('a'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => (waiting > 0 ? (waiting--, true) : false),
            purgeRetention: async () => {
              throw new Error('purge failed');
            },
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => errors.push(error),
    });
    await settle();
    await host.stop();
    expect(waiting).toBe(0);
    expect(errors).toHaveLength(1);
  });

  it('wake() ends an idle sleep so new work is delivered at once', async () => {
    let waiting = 0;
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('a'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => (waiting > 0 ? (waiting--, true) : false),
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    waiting = 3;
    host.wake();
    await settle();
    await host.stop();
    expect(waiting).toBe(0);
  });

  it('does not sleep on a round during which a message arrived', async () => {
    let calls = 0;
    let wake = () => {};
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('a'),
          backend: {
            reconcile: async () => 0,
            runOne: async () => {
              await null; // a claim is a database round trip
              // The first claim misses a message that commits right after it.
              if (++calls === 1) wake();
              return false;
            },
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    wake = () => host.wake();
    await settle();
    await host.stop();
    expect(calls).toBe(2);
  });

  it('recovers each principal at start and on its interval, never per delivery turn', async () => {
    const recovered: string[] = [];
    let waiting = 40;
    const reconcile = async (who: { principalId: string }) => {
      recovered.push(who.principalId);
      // A full batch for "busy" first, so its recovery repeats once in the same pass.
      return who.principalId === 'busy' && recovered.length === 1 ? 100 : 0;
    };
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('busy'),
          backend: { reconcile, runOne: async () => (waiting > 0 ? (waiting--, true) : false) },
        },
        { identity: identity('idle'), backend: { reconcile, runOne: async () => false } },
      ],
      concurrency: 2,
      pollIntervalMs: 60_000,
      recoveryIntervalMs: 60_000,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(waiting).toBe(0);
    expect(recovered).toEqual(['busy', 'busy', 'idle']);
  });

  it('wakes idle workers when recovery re-binds work', async () => {
    let waiting = 0;
    let passes = 0;
    const host = startMessageDeliveryHost({
      registrations: [
        {
          identity: identity('a'),
          backend: {
            // The second pass finds lost jobs and re-binds them.
            reconcile: async () => (++passes === 2 ? ((waiting = 3), 3) : 0),
            runOne: async () => (waiting > 0 ? (waiting--, true) : false),
          },
        },
      ],
      concurrency: 1,
      pollIntervalMs: 60_000,
      recoveryIntervalMs: 30,
      onError: (error) => {
        throw error;
      },
    });
    await settle();
    await host.stop();
    expect(passes).toBeGreaterThanOrEqual(2);
    expect(waiting).toBe(0);
  });

  it('rejects unbounded or empty host configuration', () => {
    expect(() =>
      startMessageDeliveryHost({
        registrations: [],
        concurrency: 1,
        pollIntervalMs: 10,
        onError: () => {},
      }),
    ).toThrow('bounded');
    expect(() =>
      startMessageDeliveryHost({
        registrations: [
          {
            identity: identity('a'),
            backend: { reconcile: async () => 0, runOne: async () => false },
          },
        ],
        concurrency: 1,
        pollIntervalMs: 10,
        retentionPurgeIntervalMs: 0,
        onError: () => {},
      }),
    ).toThrow('bounded');
  });
});

describe('message host process contract', () => {
  const run = (module: string) =>
    new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
      const child = fork(
        fileURLToPath(new URL('../../services/agentdb/dist/message-host.js', import.meta.url)),
        [fileURLToPath(new URL(`./fixtures/message-host/${module}`, import.meta.url))],
        { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
      );
      let stdout = '';
      let stderr = '';
      child.stdout!.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
        if (stdout.includes('\n') && child.connected)
          child.send('shutdown', () => child.disconnect());
      });
      child.stderr!.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.once('error', reject);
      child.once('exit', (code) => resolve({ stdout, stderr, code }));
    });

  it('prints one readiness line on stdout after start and drains on shutdown', async () => {
    const result = await run('installed-host.mjs');
    expect(result.code).toBe(0);
    expect(
      result.stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([{ status: 'ready', service: 'message-host', metricsUrl: null }]);
  }, 20000);

  it('prints one bounded startup failure line on stderr and exits non-zero', async () => {
    const result = await run('broken-host.mjs');
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr.trim())).toEqual({
      msg: 'startup_failed',
      service: 'message-host',
      error_class: 'configuration',
    });
    expect(result.stderr).not.toContain('CANARY_SECRET');
  }, 20000);
});
