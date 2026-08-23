import type { PoolConfig, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  SERVICE_POOL_ROLES,
  createRuntimePools,
  type DualPoolRoles,
  type PoolHandle,
} from '../../packages/platform-runtime/src/index.ts';

const passwords = {
  AGENTDB_PASSWORD_agentdb_api: 'api-secret',
  AGENTDB_PASSWORD_agentdb_queue_api: 'queue-api-secret',
  AGENTDB_PASSWORD_agentdb_coordinator: 'coordinator-secret',
  AGENTDB_PASSWORD_agentdb_queue_coordinator: 'queue-coordinator-secret',
};

function fakePoolFactory(events: string[] = []) {
  const configs: PoolConfig[] = [];
  const ends: Array<ReturnType<typeof vi.fn>> = [];
  class FakePool {
    readonly end = vi.fn(async () => {
      events.push('end');
    });

    constructor(config: PoolConfig) {
      configs.push(config);
      ends.push(this.end);
    }

    async connect(): Promise<PoolClient> {
      events.push(`connect:${String(configs.at(-1)?.user)}`);
      return { release: () => events.push('release') } as unknown as PoolClient;
    }
  }
  return { configs, ends, PoolClass: FakePool as unknown as new (config: PoolConfig) => PoolHandle };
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
      },
      {
        host: '127.0.0.1',
        port: 55432,
        database: 'agentdb',
        user: 'agentdb_queue_api',
        password: 'queue-api-secret',
        options: '-c search_path=pgboss,pg_catalog',
      },
    ]);
    await pools.connect();
    await Promise.all([pools.close(), pools.close()]);
    expect(fake.ends.map((end) => end.mock.calls.length)).toEqual([1, 1]);
  });

  it.each(['0', '65536', '1.5', 'secret'])('rejects invalid port %s before construction', (port) => {
    const fake = fakePoolFactory();
    expect(() =>
      createRuntimePools({
        service: 'api',
        env: { ...passwords, POSTGRES_HOST_PORT: port },
        PoolClass: fake.PoolClass,
      }),
    ).toThrow(/POSTGRES_HOST_PORT/);
    expect(fake.configs).toHaveLength(0);
  });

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
    await expect(pools.connect()).rejects.toThrow('connection failed');
    expect(fake.ends.map((end) => end.mock.calls.length)).toEqual([1, 1]);
  });
});
