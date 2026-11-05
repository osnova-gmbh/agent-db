import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { rollbackForReuse } from '../../packages/database/src/connection-recovery.ts';
import { CommandError } from '../../packages/database/src/sql.ts';

describe('failed transaction cleanup', () => {
  it('discards a connection when rollback itself fails', async () => {
    const query = vi.fn().mockRejectedValue(new Error('connection closed'));
    expect(
      await rollbackForReuse({ query } as unknown as PoolClient, new Error('original failure')),
    ).toBe(false);
    expect(query).toHaveBeenCalledWith('ROLLBACK');
  });
  it('does not queue rollback on an unacknowledged query, including translated errors', async () => {
    const query = vi.fn();
    expect(
      await rollbackForReuse(
        { query } as unknown as PoolClient,
        new CommandError('Query read timeout'),
      ),
    ).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
});
