import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  artifact,
  asAdmin,
  call,
  hash,
  startIntakeDatabase,
  stopIntakeDatabase,
} from './intake-queue.helpers.ts';

/**
 * Minimal case intakes (migration 20261218000500): idempotent accept on (tenant, source,
 * external event id) with its artifact commitment, and receipt lookup, on PostgreSQL 17.
 */

beforeAll(async () => {
  await startIntakeDatabase('55452', 'case-intakes');
}, 300_000);

afterAll(async () => {
  await stopIntakeDatabase();
});

describe('case intakes (PostgreSQL 17)', () => {
  it('accepts and looks up case intakes idempotently', async () => {
    const content = await artifact('intake-content');
    const request = [
      null,
      'api',
      `event-${randomUUID()}`,
      content.artifactId,
      content.sha256,
      Buffer.byteLength('intake-content'),
      'application/json',
      'internal',
      'api.upload',
      { channel: 'api' },
      null,
    ];
    const accept = (key: string, args: unknown[] = request) =>
      call(
        asAdmin,
        'core.cmd_accept_case_intake($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)',
        [...args, key, hash(JSON.stringify(args))],
      );
    const first = await accept('accept-1');
    expect(first).toMatchObject({
      source: 'api',
      externalEventId: request[2],
      artifactId: content.artifactId,
      status: 'accepted',
      sourceType: 'api.upload',
    });
    expect(await accept('accept-1')).toEqual(first);
    // The same receipt identity under a new key returns the same receipt.
    expect((await accept('accept-2'))['intakeId']).toBe(first['intakeId']);
    // A changed commitment for the same receipt identity is a conflict.
    const other = await artifact('other-content');
    const changed = [...request];
    changed[3] = other.artifactId;
    changed[4] = other.sha256;
    changed[5] = Buffer.byteLength('other-content');
    await expect(accept('accept-3', changed)).rejects.toThrow(/^idempotency_conflict$/);

    const lookup = await call(asAdmin, 'core.lookup_intake_receipt($1::jsonb)', [
      { source: 'api', externalEventId: request[2] },
    ]);
    expect(lookup['intakeId']).toBe(first['intakeId']);
    await expect(
      call(asAdmin, 'core.lookup_intake_receipt($1::jsonb)', [
        { source: 'api', externalEventId: 'missing' },
      ]),
    ).rejects.toThrow(/^not_found$/);
  });
});
