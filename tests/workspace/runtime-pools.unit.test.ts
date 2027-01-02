import type { PoolConfig, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PG_POOL_MAX,
  DEFAULT_PAYLOAD_RELAY_POOL_MAX,
  SERVICE_POOL_ROLES,
  createRuntimePools,
  parsePoolMax,
  payloadRelayPoolMax,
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
        max: DEFAULT_PG_POOL_MAX,
        min: 2,
        idleTimeoutMillis: 300_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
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
        max: 16,
        min: 0,
        idleTimeoutMillis: 300_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        options: '-c search_path=pgboss,pg_catalog',
        connectionTimeoutMillis: 5_000,
        query_timeout: 2_000,
        statement_timeout: 2_000,
      },
    ]);
    expect(DEFAULT_PG_POOL_MAX).toBe(48);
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

  it('configures pg.Pool max via env vars and explicit options with default 48', () => {
    expect(parsePoolMax(undefined)).toBe(48);
    const envFake = fakePoolFactory();
    createRuntimePools({
      service: 'api',
      env: { ...passwords, AGENTDB_PG_POOL_MAX: '64' },
      PoolClass: envFake.PoolClass,
    });
    expect(envFake.configs.map((config) => config.max)).toEqual([64, 64]);

    const perSchemaFake = fakePoolFactory();
    createRuntimePools({
      service: 'api',
      env: {
        ...passwords,
        AGENTDB_PG_POOL_MAX: '64',
        AGENTDB_PG_CORE_POOL_MAX: '96',
        AGENTDB_PG_QUEUE_POOL_MAX: '24',
      },
      PoolClass: perSchemaFake.PoolClass,
    });
    expect(perSchemaFake.configs.map((config) => config.max)).toEqual([96, 24]);

    const optionFake = fakePoolFactory();
    createRuntimePools({
      service: 'api',
      env: { ...passwords, AGENTDB_PG_POOL_MAX: '64' },
      coreMax: 72,
      queueMax: 16,
      PoolClass: optionFake.PoolClass,
    });
    expect(optionFake.configs.map((config) => config.max)).toEqual([72, 16]);
  });

  it.each(['0', '-4', '1.5', '1025', 'invalid'])(
    'rejects invalid pool max %s before construction',
    (value) => {
      const fake = fakePoolFactory();
      expect(() =>
        createRuntimePools({
          service: 'api',
          env: { ...passwords, AGENTDB_PG_POOL_MAX: value },
          PoolClass: fake.PoolClass,
        }),
      ).toThrow(/AGENTDB_PG_POOL_MAX/);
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

  it('keeps idle connections for at least a minute and rejects shorter settings', () => {
    const fake = fakePoolFactory();
    createRuntimePools({
      service: 'api',
      env: { ...passwords, AGENTDB_PG_IDLE_TIMEOUT_MS: '90000', AGENTDB_PG_CORE_POOL_MIN: '4' },
      PoolClass: fake.PoolClass,
    });
    expect(fake.configs[0]).toMatchObject({ idleTimeoutMillis: 90_000, min: 4 });
    expect(() =>
      createRuntimePools({
        service: 'api',
        env: { ...passwords, AGENTDB_PG_IDLE_TIMEOUT_MS: '10000' },
        PoolClass: fake.PoolClass,
      }),
    ).toThrow(/AGENTDB_PG_IDLE_TIMEOUT_MS/);
  });

  it('refuses pool sizes that cannot fit the server connection budget', () => {
    const fake = fakePoolFactory();
    expect(() =>
      createRuntimePools({
        service: 'api',
        env: { ...passwords, AGENTDB_PG_MAX_CONNECTIONS: '60' },
        PoolClass: fake.PoolClass,
      }),
    ).toThrow(/exceed AGENTDB_PG_MAX_CONNECTIONS/);
    expect(() =>
      createRuntimePools({
        service: 'api',
        env: { ...passwords, AGENTDB_PG_MAX_CONNECTIONS: '100' },
        PoolClass: fake.PoolClass,
      }),
    ).not.toThrow();
  });

  it('sizes the payload relay pool: off without a relay port, the default when unset or empty', () => {
    expect(payloadRelayPoolMax({})).toBe(0);
    expect(payloadRelayPoolMax({ AGENTDB_PAYLOAD_RELAY_PORT: '' })).toBe(0);
    const on = { AGENTDB_PAYLOAD_RELAY_PORT: '7443' };
    expect(payloadRelayPoolMax(on)).toBe(DEFAULT_PAYLOAD_RELAY_POOL_MAX);
    // An empty value is the relay default (4), never the core pool default (48).
    expect(payloadRelayPoolMax({ ...on, AGENTDB_PAYLOAD_RELAY_POOL_MAX: '' })).toBe(4);
    expect(payloadRelayPoolMax({ ...on, AGENTDB_PAYLOAD_RELAY_POOL_MAX: '2' })).toBe(2);
    for (const bad of ['0', '-1', 'x', '1025'])
      expect(() => payloadRelayPoolMax({ ...on, AGENTDB_PAYLOAD_RELAY_POOL_MAX: bad })).toThrow(
        /AGENTDB_PAYLOAD_RELAY_POOL_MAX/,
      );
  });

  it('counts the payload relay pool toward the API connection budget when the relay is on', () => {
    const fake = fakePoolFactory();
    // 48 core + 16 queue + 6 reserved = 70; the relay pool adds 4 by default.
    const create = (service: 'api' | 'coordinator', extra: Record<string, string>) =>
      createRuntimePools({
        service,
        env: { ...passwords, AGENTDB_PG_MAX_CONNECTIONS: '73', ...extra },
        PoolClass: fake.PoolClass,
      });
    expect(() => create('api', {})).not.toThrow();
    expect(() => create('api', { AGENTDB_PAYLOAD_RELAY_PORT: '7443' })).toThrow(
      /\(48 \+ 16 \+ 4 payload relay \+ 6 reserved\) exceed AGENTDB_PG_MAX_CONNECTIONS=73/,
    );
    expect(() =>
      create('api', { AGENTDB_PAYLOAD_RELAY_PORT: '7443', AGENTDB_PAYLOAD_RELAY_POOL_MAX: '3' }),
    ).not.toThrow();
    // The coordinator runs no relay, whatever its environment says.
    expect(() => create('coordinator', { AGENTDB_PAYLOAD_RELAY_PORT: '7443' })).not.toThrow();
  });
});
