import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';

describe('bounded processing batch authority', () => {
  let stack: GovernanceStack;
  let item: Record<string, unknown>;
  const path = (): string => `/v1/tenants/${stack.ids.tenantA}/processing-items/queries/batch`;
  beforeAll(async () => {
    stack = await startGovernanceStack('processing_batch', 18842);
    item = (await processingFixture(stack).admit('batch-' + randomUUID())).item;
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('records the generated API cohort without changing the schema compatibility surface', async () => {
    const versions = await stack.ownerQuery(
      "SELECT component,version FROM core.component_versions WHERE component IN ('schema','openapi') ORDER BY component",
    );
    expect(versions.rows).toEqual([
      { component: 'openapi', version: RELEASE_MANIFEST.components.openapi },
      { component: 'schema', version: RELEASE_MANIFEST.components.schema },
    ]);
  });

  it('returns singular read-equivalent current state and run pins with unavailable IDs in input order', async () => {
    const missing = randomUUID();
    const response = await stack.post(
      path(),
      { processingIds: [missing, item.processingId] },
      stack.ada('batch-read'),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const rows = response.body.items as Array<Record<string, unknown>>;
    expect(rows[0]).toEqual({
      processingId: missing,
      status: 'unavailable',
      processing: null,
      run: null,
    });
    const singular = await stack.get(
      '/v1/processing-items/' + item.processingId,
      stack.ada('singular'),
    );
    expect(rows[1]?.processing).toEqual(singular.body);
    expect(rows[1]?.run).toMatchObject({
      runId: item.runId,
      installationId: stack.ids.installationA,
    });
  });
  it('does not leak across tenants or to a same-tenant principal without run.read', async () => {
    const denied = await stack.post(
      path(),
      { processingIds: [item.processingId] },
      stack.cam('denied'),
    );
    expect(denied.status, JSON.stringify(denied.body)).toBe(200);
    expect(denied.body.items).toEqual([
      { processingId: item.processingId, status: 'unavailable', processing: null, run: null },
    ]);
    const other = await stack.post(
      path(),
      { processingIds: [item.processingId] },
      stack.bev('cross'),
    );
    expect(other.status).toBe(404);
  });
  it('rejects empty, duplicate, excessive, malformed and extra input', async () => {
    for (const body of [
      { processingIds: [] },
      { processingIds: [item.processingId, item.processingId] },
      { processingIds: Array.from({ length: 51 }, () => randomUUID()) },
      { processingIds: ['invalid'] },
      { processingIds: [item.processingId], namespace: 'untrusted' },
    ]) {
      expect((await stack.post(path(), body, stack.ada('bounds-' + randomUUID()))).status).toBe(
        400,
      );
    }
  });
  it('observes version changes and grant revocation in a new request', async () => {
    await stack.ownerQuery(
      'UPDATE core.processing_items SET version=version+1 WHERE tenant_id=$1 AND processing_id=$2',
      [stack.ids.tenantA, item.processingId],
    );
    const changed = await stack.post(
      path(),
      { processingIds: [item.processingId] },
      stack.ada('new-version'),
    );
    expect(
      (changed.body.items as Array<{ processing: { version: number } }>)[0]?.processing.version,
    ).toBe(Number(item.version) + 1);
    await stack.ownerQuery(
      'UPDATE core.run_access_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND run_id=$2 AND principal_id=$3',
      [stack.ids.tenantA, item.runId, stack.ids.ada],
    );
    const revoked = await stack.post(
      path(),
      { processingIds: [item.processingId] },
      stack.ada('revoked'),
    );
    expect((revoked.body.items as Array<{ status: string }>)[0]?.status).toBe('unavailable');
  });
});
