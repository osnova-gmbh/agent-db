import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryTelemetry } from '../../packages/observability/src/metrics.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { createPrincipalMembershipDirectory } from '../../packages/database/src/principal-directory.ts';
import { checkoutTimed } from '../../packages/database/src/request-timing.ts';

const identity = {
  scope: 'tenant' as const,
  tenantId: '11111111-1111-4111-8111-111111111111',
  principalId: '22222222-2222-4222-8222-222222222222',
  requestId: '33333333-3333-4333-8333-333333333333',
  correlationId: '44444444-4444-4444-8444-444444444444',
};

function fixture(failCommit = false) {
  const queries: string[] = [];
  const query = vi.fn(async (sql: string) => {
    queries.push(sql);
    if (failCommit && sql === 'COMMIT') throw new Error('private sql parameter');
    return { rows: [{ result: { found: true } }] };
  });
  const release = vi.fn();
  const client = { query, release };
  const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
  return { client, pool, release, query, queries };
}

describe('redacted database driver timing', () => {
  it('records each checkout and statement without adding SQL or retaining identities', async () => {
    const f = fixture();
    const telemetry = createMemoryTelemetry();
    const directory = createPrincipalMembershipDirectory(f.pool, telemetry.port);
    await directory.lookupIdentity('secret issuer', 'secret subject');
    await directory.listActiveMemberships('secret principal');
    await createApiRequestUnitOfWork(f.pool, { telemetry: telemetry.port }).run(identity, (scope) =>
      scope.queries.execute({ name: 'processing.get', input: { processingId: 'secret-id' } }),
    );
    expect(f.queries).toHaveLength(6);
    expect(f.release).toHaveBeenCalledTimes(3);
    const statements = telemetry.events.filter(
      (event) => event.name === 'database.driver_statements',
    );
    expect(statements).toHaveLength(6);
    expect(statements.map((event) => event.attributes.phase)).toEqual([
      'sql',
      'sql',
      'begin',
      'context',
      'sql',
      'commit',
    ]);
    expect(telemetry.events.filter((event) => event.attributes.phase === 'pool')).toHaveLength(3);
    expect(JSON.stringify(telemetry.events)).not.toMatch(/secret|SELECT|11111111/);
    expect(f.client.query).toBe(f.query);
  });
  it('measures failures, preserves rollback and releases once', async () => {
    const f = fixture(true);
    const telemetry = createMemoryTelemetry();
    await expect(
      createApiRequestUnitOfWork(f.pool, { telemetry: telemetry.port }).run(
        identity,
        async () => 1,
      ),
    ).rejects.toThrow('private sql parameter');
    expect(f.queries.at(-1)).toBe('ROLLBACK');
    expect(f.release).toHaveBeenCalledOnce();
    expect(telemetry.events).toContainEqual(
      expect.objectContaining({
        name: 'database.duration_ms',
        attributes: expect.objectContaining({ phase: 'commit', outcome: 'error' }),
      }),
    );
  });
  it('does not let telemetry exceptions invalidate a successful commit', async () => {
    const f = fixture();
    expect(
      await createApiRequestUnitOfWork(f.pool, {
        telemetry: {
          capability: 'redacted-telemetry',
          record: () => {
            throw new Error('exporter unavailable');
          },
        },
      }).run(identity, async () => 7),
    ).toBe(7);
    expect(f.queries.at(-1)).toBe('COMMIT');
    expect(f.release).toHaveBeenCalledOnce();
  });
  it('records connection rejection without pretending a statement executed', async () => {
    const telemetry = createMemoryTelemetry();
    const pool = {
      connect: async () => {
        throw new Error('connection unavailable');
      },
    } as unknown as Pool;
    await expect(checkoutTimed(pool, telemetry.port, 'identity')).rejects.toThrow();
    expect(telemetry.events).toHaveLength(1);
    expect(telemetry.events[0]?.attributes.outcome).toBe('error');
  });
});
