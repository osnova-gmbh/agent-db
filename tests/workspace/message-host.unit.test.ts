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
  it('rejects unbounded or empty host configuration', () => {
    expect(() =>
      startMessageDeliveryHost({
        registrations: [],
        concurrency: 1,
        pollIntervalMs: 10,
        onError: () => {},
      }),
    ).toThrow('bounded');
  });
});
