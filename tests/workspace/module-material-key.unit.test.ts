import { expect, it, vi } from 'vitest';
import {
  MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
  platformContractDigest,
} from '../../packages/module-kit/src/index.js';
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

const major2Snapshots = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.filter((s) => s.major === 2);

it.each(
  major2Snapshots.flatMap((snapshot) =>
    (['module.material', 'module.resource_material'] as const).map((name) => [
      name,
      snapshot.minor,
      platformContractDigest(snapshot),
    ]),
  ),
)('accepts %s preflight for published ABI 2.%i digest', async (name, minor, sha256) => {
  const query = vi.fn(async (...args: [string, unknown[]?]) =>
    args[0].includes('to_regprocedure')
      ? { rows: [{ material: false, dispatch: true }] }
      : { rows: [{ major: 2, minor, sha256 }] },
  );
  const client = { query } as SqlClient;
  expect(
    await dispatchModuleQuery(client, name, {
      moduleKey: 'test.module',
      idempotencyKey: 'preflight-key',
    }),
  ).toEqual({
    materials: [],
    maxBytes: 1048576,
  });
});

it.each([
  {
    label: 'unknown future ABI 2 minor',
    row: {
      major: 2,
      minor: Math.max(...major2Snapshots.map((s) => s.minor)) + 1,
      sha256: '0'.repeat(64),
    },
  },
  {
    label: 'mismatched digest for published ABI 2.1',
    row: { major: 2, minor: 1, sha256: '0'.repeat(64) },
  },
  {
    label: 'unsupported major version',
    row: { major: 3, minor: 0, sha256: '0'.repeat(64) },
  },
])('rejects module.material preflight for $label', async ({ row }) => {
  const query = vi.fn(async (...args: [string, unknown[]?]) =>
    args[0].includes('to_regprocedure')
      ? { rows: [{ material: false, dispatch: true }] }
      : { rows: [row] },
  );
  const client = { query } as SqlClient;
  await expect(
    dispatchModuleQuery(client, 'module.material', { idempotencyKey: 'bad-contract' }),
  ).rejects.toMatchObject({
    code: 'internal_error',
    detail: 'unsupported module evidence contract',
  });
});
