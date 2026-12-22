import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { platformHeaders } from './publication-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import {
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

// Proves the v2 queue cleanup surface on the single core.queue (CONTEXT §3.2) and the
// governance coverage report (§3.3) through the HTTP API on PostgreSQL 17.
let stack: WorkLineageStack;
let tenantId: string;
let installationId: string;
let definitionId: string;

beforeAll(async () => {
  stack = await startWorkLineageStack({
    project: `queue-cleanup-${randomUUID()}`,
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  tenantId = stack.ids.tenantA!;
  installationId = stack.ids.installationA!;
  const installation = await stack.ownerQuery(
    'SELECT definition_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2',
    [tenantId, installationId],
  );
  definitionId = String(installation.rows[0]?.definition_id);
  // The dead letter is a tenant-admin surface (core.require_queue_admin): the shared seed
  // makes bev a plain member of tenant B, so the cross-tenant checks below get an admin
  // of B, the strongest caller that still must not see or redrive tenant A's rows.
  const otherAdmin = await stack.post(
    '/v1/admin/memberships',
    { tenantId: stack.ids.tenantB, principalId: stack.ids.bev, role: 'tenant_admin' },
    platformHeaders(`queue-cleanup-bev-admin-${randomUUID()}`),
  );
  if (otherAdmin.status !== 201)
    throw new Error(`tenant B admin setup failed: ${JSON.stringify(otherAdmin.body)}`);
}, 300_000);

afterAll(async () => {
  await stack?.stop();
});

async function seedQueueRow(state: 'dead' | 'ready', generation = 1, attempts = 3) {
  const itemId = randomUUID();
  await stack.ownerQuery(
    `INSERT INTO core.queue
       (tenant_id,item_id,definition_id,installation_id,kind,root_item_id,generation,state,
        dead_reason,dead_at,priority,available_at,max_attempts,attempt_count,payload)
     VALUES ($1,$2,$3,$4,'work',$2,$5,$6,
        CASE WHEN $6='dead' THEN 'attempts_exhausted' END,
        CASE WHEN $6='dead' THEN now() END,
        0,now() - interval '90 seconds',3,$7,'{"poison":true}'::jsonb)`,
    [tenantId, itemId, definitionId, installationId, generation, state, attempts],
  );
  return itemId;
}

const readRow = async (itemId: string) =>
  (
    await stack.ownerQuery(
      'SELECT state,generation,attempt_count,dead_reason FROM core.queue WHERE tenant_id=$1 AND item_id=$2',
      [tenantId, itemId],
    )
  ).rows;

const eventsFor = async (itemId: string) =>
  (
    await stack.ownerQuery(
      `SELECT event_type,actor_principal_id,payload FROM core.events
        WHERE tenant_id=$1 AND payload::text LIKE '%' || $2 || '%' ORDER BY seq`,
      [tenantId, itemId],
    )
  ).rows;

describe('dead letter on core.queue', () => {
  it('lists, refuses a non-admin redrive, redrives with a new generation, then discards', async () => {
    const itemId = await seedQueueRow('dead', 4, 3);
    const admin = stack.mailboxAdmin;

    const listed = await stack.get(
      `/v1/queue/dead?definition_id=${definitionId}`,
      admin(randomUUID()),
    );
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    expect(JSON.stringify(listed.body)).toContain(itemId);
    const otherTenant = await stack.get('/v1/queue/dead', stack.bev(randomUUID()));
    expect(otherTenant.status).toBe(200);
    expect(JSON.stringify(otherTenant.body)).not.toContain(itemId);

    const path = `/v1/queue/dead/${itemId}/redrive`;
    expect((await stack.post(path, {}, admin(randomUUID()))).status).toBe(400);
    const member = await stack.post(path, { reason: 'try again' }, stack.ada(randomUUID()));
    // core.require_queue_admin hides the queue from non-admins: not_found, no existence oracle.
    expect(member.status, JSON.stringify(member.body)).toBe(404);
    expect((await stack.get('/v1/queue/dead', stack.ada(randomUUID()))).status).toBe(404);
    expect(await readRow(itemId)).toEqual([
      { state: 'dead', generation: 4, attempt_count: 3, dead_reason: 'attempts_exhausted' },
    ]);
    expect((await stack.post(path, { reason: 'x' }, stack.bev(randomUUID()))).status).toBe(404);

    const key = randomUUID();
    const redriven = await stack.post(path, { reason: 'payload fixed' }, admin(key));
    expect(redriven.status, JSON.stringify(redriven.body)).toBe(200);
    expect((await stack.post(path, { reason: 'payload fixed' }, admin(key))).body).toEqual(
      redriven.body,
    );
    const [row] = await readRow(itemId);
    expect(row).toMatchObject({ state: 'ready', attempt_count: 0 });
    expect(Number(row?.generation)).toBeGreaterThan(4);
    const redriveEvents = await eventsFor(itemId);
    expect(redriveEvents).toHaveLength(1);
    expect(redriveEvents[0]?.actor_principal_id).toBe(stack.ids['a2-mailbox-admin']);
    expect(JSON.stringify(redriveEvents[0]?.payload)).toContain('payload fixed');

    // A ready row is not dead: discard and a second redrive are refused.
    const discardPath = `/v1/queue/dead/${itemId}/discard`;
    expect((await stack.post(discardPath, { reason: 'r' }, admin(randomUUID()))).status).toBe(404);
    expect((await stack.post(path, { reason: 'again' }, admin(randomUUID()))).status).toBe(404);

    const dead = await seedQueueRow('dead');
    const deadDiscard = `/v1/queue/dead/${dead}/discard`;
    expect((await stack.post(deadDiscard, { reason: 'r' }, stack.ada(randomUUID()))).status).toBe(
      404,
    );
    const discarded = await stack.post(
      deadDiscard,
      { reason: 'unrecoverable' },
      admin(randomUUID()),
    );
    expect(discarded.status, JSON.stringify(discarded.body)).toBe(200);
    expect((await eventsFor(dead)).map((e) => JSON.stringify(e.payload))).toEqual([
      expect.stringContaining('unrecoverable'),
    ]);
    const relisted = await stack.get('/v1/queue/dead', admin(randomUUID()));
    expect(JSON.stringify(relisted.body)).not.toContain(dead);
    expect(
      (await stack.post(`/v1/queue/dead/${dead}/redrive`, { reason: 'r' }, admin(randomUUID())))
        .status,
    ).toBe(404);
  });

  it('lets a platform operator redrive a dead row', async () => {
    const itemId = await seedQueueRow('dead', 2, 3);
    const redriven = await stack.post(
      `/v1/queue/dead/${itemId}/redrive`,
      { reason: 'operator redrive' },
      platformHeaders(randomUUID()),
    );
    expect(redriven.status, JSON.stringify(redriven.body)).toBe(200);
    const [row] = await readRow(itemId);
    expect(row).toMatchObject({ state: 'ready', attempt_count: 0, generation: 3 });
    expect((await eventsFor(itemId)).map((e) => JSON.stringify(e.payload))).toEqual([
      expect.stringContaining('operator redrive'),
    ]);
  });
});

describe('queue stats', () => {
  it('counts rows per definition and state and reports the oldest ready age', async () => {
    const before = await stack.get(
      `/v1/queue/stats?definition_id=${definitionId}`,
      stack.ada(randomUUID()),
    );
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    await seedQueueRow('ready', 1, 0);
    await seedQueueRow('ready', 1, 0);
    await seedQueueRow('dead');
    const after = await stack.get(
      `/v1/queue/stats?definition_id=${definitionId}`,
      stack.ada(randomUUID()),
    );
    expect(after.status).toBe(200);
    const rows = (after.body['items'] ?? after.body['stats']) as Record<string, unknown>[];
    const prior =
      ((before.body['items'] ?? before.body['stats']) as Record<string, unknown>[]) ?? [];
    const count = (list: Record<string, unknown>[], state: string) =>
      Number(
        list.find((r) => r['state'] === state && r['definitionId'] === definitionId)?.['count'] ??
          0,
      );
    expect(count(rows, 'ready') - count(prior, 'ready')).toBe(2);
    expect(count(rows, 'dead') - count(prior, 'dead')).toBe(1);
    const ready = rows.find((r) => r['state'] === 'ready' && r['definitionId'] === definitionId);
    expect(Number(ready?.['oldestReadyAgeSeconds'])).toBeGreaterThanOrEqual(60);
    expect(rows.every((r) => r['tenantId'] === undefined || r['tenantId'] === tenantId)).toBe(true);
    const other = await stack.get('/v1/queue/stats', stack.bev(randomUUID()));
    expect(JSON.stringify(other.body)).not.toContain(definitionId);
  });
});

describe('governance coverage', () => {
  it('reports coverage for an enforcement point and rejects malformed input', async () => {
    const point = 'action.fixture.send';
    // The report covers the points a tenant declared, ruled or evaluated
    // (core.get_governance_coverage). Tenant A declares this one and no rule covers it.
    await stack.ownerQuery(
      `INSERT INTO core.governance_enforcement_points
         (tenant_id, enforcement_point, requires_coverage, description)
       VALUES ($1, $2, true, 'Queue cleanup coverage fixture')`,
      [tenantId, point],
    );
    const report = await stack.get(
      `/v1/governance/coverage?enforcement_point=${point}`,
      stack.mailboxAdmin(randomUUID()),
    );
    expect(report.status, JSON.stringify(report.body)).toBe(200);
    expect(JSON.stringify(report.body)).toContain(point);
    expect(report.body['points']).toEqual([
      expect.objectContaining({
        enforcementPoint: point,
        requiresCoverage: true,
        covered: false,
        gap: true,
      }),
    ]);
    expect(
      (
        await stack.get(
          '/v1/governance/coverage?enforcement_point=Bad%20Point',
          stack.ada(randomUUID()),
        )
      ).status,
    ).toBe(400);
  });
});
