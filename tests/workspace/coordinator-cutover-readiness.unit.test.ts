import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { requireQueueCutoverReadiness } from '../../services/agentdb/src/wiring/queue-cutover-readiness.ts';

function poolWith(readiness: object) {
  const query = vi.fn(async () => ({ rows: [{ readiness }] }));
  return { pool: { query } as unknown as Pick<Pool, 'query'>, query };
}

describe('production coordinator cutover readiness', () => {
  it('rejects a populated legacy state before starting queue-only consumers', async () => {
    const { pool, query } = poolWith({
      ready: false,
      cutoverEnabled: true,
      unboundRunnableDispatches: 1,
    });
    await expect(requireQueueCutoverReadiness(pool, 'production')).rejects.toThrow(
      'pg-boss coordinator cutover is not ready',
    );
    expect(query).toHaveBeenCalledWith('SELECT core.queue_cutover_readiness() AS readiness');
  });

  it('starts after the database proves cutover, while isolated test mode stays usable', async () => {
    const { pool, query } = poolWith({ ready: true, cutoverEnabled: true });
    await requireQueueCutoverReadiness(pool, 'production');
    await requireQueueCutoverReadiness(pool, 'test');
    expect(query).toHaveBeenCalledOnce();
  });
});
