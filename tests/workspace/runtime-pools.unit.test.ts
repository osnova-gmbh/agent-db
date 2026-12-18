import type { PoolConfig, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  SERVICE_POOL_ROLES,
  createRuntimePools,
  type DualPoolRoles,
  type PoolHandle,
} from '../../packages/platform-runtime/src/index.ts';

const passwords = {
  AGENTDB_DEPLOYMENT_MODE: 'test',
  AGENTDB_PASSWORD_agentdb_api: 'api-secret',
  AGENTDB_PASSWORD_agentdb_queue_api: 'queue-api-secret',
  AGENTDB_PASSWORD_agentdb_coordinator: 'coordinator-secret',
  AGENTDB_PASSWORD_agentdb_queue_coordinator: 'queue-coordinator-secret',
};

function fakePoolFactory(events: string[] = []) {
  const configs: PoolConfig[] = [];
  const ends: Array<ReturnType<typeof vi.fn>> = [];
  const errorListeners: Array<(error: Error) => void> = [];
  class FakePool {
    readonly role: string;
    readonly end = vi.fn(async () => {
      events.push('end');
    });

    constructor(config: PoolConfig) {
      this.role = String(config.user);
      configs.push(config);
      ends.push(this.end);
    }

    async connect(): Promise<PoolClient> {
      events.push(`connect:${this.role}`);
      return { release: () => events.push('release') } as unknown as PoolClient;
    }

    async query(): Promise<{ rows: never[] }> {
      return { rows: [] };
    }

    on(event: 'error', listener: (error: Error) => void): this {
      if (event === 'error') {
        errorListeners.push(listener);
      }
      return this;
    }
  }
  return {
    configs,
    ends,
    errorListeners,
    PoolClass: FakePool as unknown as new (config: PoolConfig) => PoolHandle,
  };
}

describe('runtime dual pools', () => {
  it('defines the exact role mappings', () => {
    expect(SERVICE_POOL_ROLES).toEqual({
      api: { core: 'agentdb_api', queue: 'agentdb_queue_api' },
      coordinator: {
        core: 'agentdb_coordinator',
        queue: 'agentdb_queue_coordinator',
      },
    });
  });

  it('creates exactly two isolated API pools with repository defaults', async () => {
    const fake = fakePoolFactory();
    const pools = createRuntimePools({ service: 'api', env: passwords, PoolClass: fake.PoolClass });
    expect(fake.configs).toEqual([
      {
        host: '127.0.0.1',
        port: 55432,
        database: 'agentdb',
        user: 'agentdb_api',
        password: 'api-secret',
        options: '-c search_path=core,pg_catalog',
        connectionTimeoutMillis: 5_000,
        query_timeout: 2_000,
        statement_timeout: 2_000,
      },
      {
        host: '127.0.0.1',
        port: 55432,
        database: 'agentdb',
        user: 'agentdb_queue_api',
        password: 'queue-api-secret',
        options: '-c search_path=pgboss,pg_catalog',
        connectionTimeoutMillis: 5_000,
        query_timeout: 2_000,
        statement_timeout: 2_000,
      },
    ]);
    await pools.connect();
    expect(fake.configs.map((config) => config.user)).toEqual(['agentdb_api', 'agentdb_queue_api']);
    await Promise.all([pools.close(), pools.close()]);
    expect(fake.ends.map((end) => end.mock.calls.length)).toEqual([1, 1]);
  });

  it('creates coordinator pools in core-then-queue connection order', async () => {
    const events: string[] = [];
    const fake = fakePoolFactory(events);
    const pools = createRuntimePools({
      service: 'coordinator',
      env: passwords,
      PoolClass: fake.PoolClass,
    });

    await pools.connect();
    await pools.close();

    expect(fake.configs.map((config) => [config.user, config.options])).toEqual([
      ['agentdb_coordinator', '-c search_path=core,pg_catalog'],
      ['agentdb_queue_coordinator', '-c search_path=pgboss,pg_catalog'],
    ]);
    expect(events.slice(0, 4)).toEqual([
      'connect:agentdb_coordinator',
      'release',
      'connect:agentdb_queue_coordinator',
      'release',
    ]);
  });

  it.each(['0', '65536', '1.5', 'secret'])(
    'rejects invalid port %s before construction',
    (port) => {
      const fake = fakePoolFactory();
      expect(() =>
        createRuntimePools({
          service: 'api',
          env: { ...passwords, POSTGRES_HOST_PORT: port },
          PoolClass: fake.PoolClass,
        }),
      ).toThrow(/POSTGRES_HOST_PORT/);
      expect(fake.configs).toHaveLength(0);
    },
  );

  it('rejects missing credentials and every invalid role class before construction', () => {
    expect(() => createRuntimePools({ service: 'api', env: {} })).toThrow(
      /AGENTDB_PASSWORD_agentdb_api/,
    );
    for (const role of [
      'agentdb_owner',
      'agentdb_migrator',
      'agentdb_deploy',
      'unknown_role',
      'agentdb_coordinator',
    ]) {
      const fake = fakePoolFactory();
      const roles = { core: role, queue: 'agentdb_queue_api' } as unknown as DualPoolRoles;
      expect(() =>
        createRuntimePools({ service: 'api', env: passwords, roles, PoolClass: fake.PoolClass }),
      ).toThrow();
      expect(fake.configs).toHaveLength(0);
    }
  });

  it('connects both pools in order and closes both after a connection failure', async () => {
    const fake = fakePoolFactory();
    const pools = createRuntimePools({ service: 'api', env: passwords, PoolClass: fake.PoolClass });
    vi.spyOn(pools.queue, 'connect').mockRejectedValueOnce(new Error('connection failed'));
    await expect(pools.connect()).rejects.toThrow('runtime pool connection failed');
    expect(fake.ends.map((end) => end.mock.calls.length)).toEqual([1, 1]);
  });

  it('routes idle pool errors through a credential-free fatal callback', () => {
    const fake = fakePoolFactory();
    const onError = vi.fn();
    createRuntimePools({
      service: 'api',
      env: passwords,
      PoolClass: fake.PoolClass,
      onError,
    });

    fake.errorListeners[0]?.(new Error('contains api-secret'));

    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith();
  });

  it('uses one close operation when shutdown races a pending connection', async () => {
    let rejectQueue!: (error: Error) => void;
    let queueStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      queueStarted = resolve;
    });
    const ends: Array<ReturnType<typeof vi.fn>> = [];
    class RacingPool {
      readonly role: string;
      readonly end = vi.fn(async () => undefined);

      constructor(config: PoolConfig) {
        this.role = String(config.user);
        ends.push(this.end);
      }

      async connect(): Promise<PoolClient> {
        if (this.role === 'agentdb_queue_api') {
          queueStarted();
          return new Promise<PoolClient>((_resolve, reject) => {
            rejectQueue = reject;
          });
        }
        return { release: vi.fn() } as unknown as PoolClient;
      }

      async query(): Promise<{ rows: never[] }> {
        return { rows: [] };
      }
    }
    const pools = createRuntimePools({
      service: 'api',
      env: passwords,
      PoolClass: RacingPool,
    });

    const connecting = pools.connect();
    await started;
    const closing = pools.close();
    rejectQueue(new Error('closed during startup'));

    await closing;
    await expect(connecting).rejects.toThrow('runtime pool connection failed');
    expect(ends.map((end) => end.mock.calls.length)).toEqual([1, 1]);
  });

  it('waits for both pool closures before reporting a sanitized failure', async () => {
    let finishQueue!: () => void;
    const queueClose = new Promise<void>((resolve) => {
      finishQueue = resolve;
    });
    class ClosingPool {
      readonly role: string;

      constructor(config: PoolConfig) {
        this.role = String(config.user);
      }

      async connect(): Promise<PoolClient> {
        return { release: vi.fn() } as unknown as PoolClient;
      }

      async query(): Promise<{ rows: never[] }> {
        return { rows: [] };
      }

      async end(): Promise<void> {
        if (this.role === 'agentdb_api') {
          throw new Error('secret database detail');
        }
        await queueClose;
      }
    }
    const pools = createRuntimePools({
      service: 'api',
      env: passwords,
      PoolClass: ClosingPool,
    });
    let settled = false;
    const closing = pools.close().finally(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);
    finishQueue();
    await expect(closing).rejects.toThrow('runtime pool shutdown failed');
  });
});
