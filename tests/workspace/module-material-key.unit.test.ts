import { expect, it, vi } from 'vitest';
import { dispatchModuleQuery } from '../../packages/database/src/commands/modules.js';
import type { SqlClient } from '../../packages/database/src/sql.js';

it.each(['module.material', 'module.resource_material'])(
  'passes the existing request key separately from the closed %s envelope',
  async (name) => {
    const query = vi.fn(async (...args: [string, unknown[]?]) =>
      args[0].includes('to_regprocedure')
        ? { rows: [{ material: true, dispatch: false }] }
        : { rows: [{ result: { materials: [], maxBytes: 1048576 } }] },
    );
    const client = { query } as SqlClient;
    const input = {
      moduleKey: 'test.module',
      input: { label: 'same' },
      idempotencyKey: 'original-key',
    };
    expect(await dispatchModuleQuery(client, name, input)).toEqual({
      materials: [],
      maxBytes: 1048576,
    });
    expect(query).toHaveBeenCalledTimes(2);
    const args = query.mock.calls[1]!;
    expect(args[0]).toContain('($1::jsonb,$2,NULL,true)');
    expect(args[1]).toEqual([
      { moduleKey: 'test.module', input: { label: 'same' } },
      'original-key',
    ]);
    expect(input.idempotencyKey).toBe('original-key');
  },
);
