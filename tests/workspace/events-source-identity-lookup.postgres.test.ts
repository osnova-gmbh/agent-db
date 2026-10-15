import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const tenantId = randomUUID();
const eventId = randomUUID();
const actorId = randomUUID();
const sourceIdentity = `event-source-index-test:${randomUUID()}`;

describe('event source identity lookup migration', () => {
  let stack: GovernanceStack;

  beforeAll(async () => {
    stack = await startGovernanceStack('event_source_lookup', 18876);
    const inserted = await stack.ownerQuery(
      `INSERT INTO core.events (
         tenant_id, event_id, type_key, type_version,
         actor_principal_id, effective_principal_id,
         occurred_at, accepted_at, correlation_id, payload,
         record_hash, source_identity
       )
       SELECT $1::uuid, $2::uuid, type_key, type_version,
              $3::uuid, $3::uuid,
              now(), now(), gen_random_uuid(), '{}'::jsonb,
              decode(repeat('ab', 32), 'hex'), $4
         FROM core.event_type_versions
        ORDER BY type_key, type_version LIMIT 1
       RETURNING event_id`,
      [tenantId, eventId, actorId, sourceIdentity],
    );
    expect(inserted.rows).toHaveLength(1);
  }, 120_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('indexes the exact replay lookup, including a null-fingerprint event', async () => {
    const migration = await stack.ownerQuery(
      `SELECT identity FROM core.schema_migrations
        WHERE identity = '000204__events_source_identity_lookup'`,
    );
    expect(migration.rows).toHaveLength(1);

    const indexes = await stack.ownerQuery(
      `SELECT pg_get_indexdef(indexrelid) AS indexdef, indisvalid, indisready
         FROM pg_index
        WHERE indexrelid = 'core.events_source_identity_lookup_idx'::regclass`,
    );
    expect(indexes.rows).toHaveLength(1);
    expect(indexes.rows[0]?.['indisvalid']).toBe(true);
    expect(indexes.rows[0]?.['indisready']).toBe(true);
    expect(indexes.rows[0]?.['indexdef']).toContain('COALESCE(tenant_id');
    expect(indexes.rows[0]?.['indexdef']).toContain('source_identity IS NOT NULL');
    expect(indexes.rows[0]?.['indexdef']).not.toContain('append_fingerprint');

    const found = await stack.ownerQuery(
      `SELECT event_id, append_fingerprint FROM core.events
        WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
              = COALESCE($1::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
          AND source_identity = $2`,
      [tenantId, sourceIdentity],
    );
    expect(found.rows).toEqual([{ event_id: eventId, append_fingerprint: null }]);
  }, 60_000);
});
