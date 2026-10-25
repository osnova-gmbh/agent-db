import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { attentionInvoice } from './attention-business.helpers.ts';
let stack: GovernanceStack;
let route: Record<string, unknown>;
let differentSource: Record<string, unknown>;
let historicalBooking: string;
let missingBooking: string;
const source = 'gmail:' + 'f'.repeat(64);
async function observe(v2 = true) {
  const result = await stack.post(
    '/v1/operational-attention/observe',
    { ...route, ...(v2 ? { sourceSchemaVersion: 2 } : {}) },
    stack.cam(randomUUID()),
  );
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
async function query(after = '0') {
  const result = await stack.post(
    '/v1/operational-attention/query',
    { ...route, after },
    stack.cam(randomUUID()),
  );
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body as { through: string; items: Array<Record<string, unknown>> };
}
describe('immutable business attention and verified future bookings', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('attention_business', 18874);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'discovery.scan')",
      [stack.ids.tenantA, stack.ids.ada],
    );
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: 'invoice:test-account',
        checkpointKey: 'business',
        scannerPrincipalId: stack.ids.ada,
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(registered.status).toBe(201);
    const scan = await stack.post(
      `/v1/mailbox-sources/${String(registered.body['sourceId'])}/scan-claims`,
      {},
      stack.ada(randomUUID()),
    );
    expect(scan.status, JSON.stringify(scan.body)).toBe(201);
    const completed = await stack.post(
      `/v1/mailbox-sources/${String(registered.body['sourceId'])}/scan-completions`,
      {
        jobId: scan.body['jobId'],
        deliveryGeneration: scan.body['deliveryGeneration'],
        expectedVersion: 0,
        state: {},
        attachments: [1, 2, 3].map((n) => ({
          eventId: createHash('sha256').update(String(n)).digest('hex'),
          messageId: 'abc123',
          attachmentRef: `part-${n}`,
        })),
      },
      stack.ada(randomUUID()),
    );
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    route = {
      namespace: 'invoice:test-account',
      installationId: stack.ids.installationA,
      sourceId: registered.body['sourceId'],
      configurationSha256: 'a'.repeat(64),
      scanGeneration: 1,
    };
    for (const capability of ['operational.attention.read', 'operational.attention.observe'])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
        [stack.ids.tenantA, stack.ids.cam, capability, route],
      );
  }, 240000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);
  it('retains v1 events and suppresses bookings before the canonical activation boundary', async () => {
    const old = await attentionInvoice(stack, source, String(route['sourceId']));
    const secondSource = await stack.post(
      '/v1/mailbox-sources',
      {
        source: 'gmail:' + 'a'.repeat(64),
        namespace: route['namespace'],
        checkpointKey: 'second-source',
        scannerPrincipalId: stack.ids.ada,
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(secondSource.status).toBe(201);
    differentSource = { ...route, sourceId: secondSource.body['sourceId'] };
    for (const capability of ['operational.attention.observe', 'operational.attention.read'])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
        [stack.ids.tenantA, stack.ids.cam, capability, differentSource],
      );
    const isolated = await stack.post(
      '/v1/operational-attention/observe',
      { ...differentSource, sourceSchemaVersion: 2 },
      stack.cam(randomUUID()),
    );
    expect(isolated.status, JSON.stringify(isolated.body)).toBe(200);
    expect(isolated.body['observedRecords']).toBe(0);
    expect(isolated.body['transitionsCreated']).toBe(0);
    const isolatedPage = await stack.post(
      '/v1/operational-attention/query',
      differentSource,
      stack.cam(randomUUID()),
    );
    expect(isolatedPage.status).toBe(200);
    expect(isolatedPage.body['items']).toEqual([]);

    await observe(false);
    const original = await query();
    expect(original.items[0]?.['source']).toMatchObject({ schema: 'teams.notification.source.v1' });
    historicalBooking = await old.book();
    expect((await observe())['transitionsCreated']).toBe(1); // recovery, never a historical booked alert
    const after = await query();
    expect(after.items[0]).toEqual(original.items[0]);
    expect(after.items.map((x) => x['transitionKind'])).toEqual(['failure', 'recovery']);
    expect((await observe())['transitionsCreated']).toBe(0);
  });
  it('snapshots business fields and emits one distinct booked event only with applied evidence', async () => {
    const prior = await query();
    const invoice = await attentionInvoice(stack, source, String(route['sourceId']));
    await observe();
    const held = await query(prior.through);
    expect(held.items).toHaveLength(1);
    expect(held.items[0]?.['source']).toMatchObject({
      schema: 'teams.notification.source.v2',
      context: {
        invoice: {
          id: invoice.invoice,
          supplier: 'Cloudflare',
          invoice_number: 'INV-TEST',
          invoice_date: '2026-10-23',
          gross_amount: '160.0000',
          currency: 'USD',
        },
        processing: {
          id: invoice.processing,
          state: 'review_required',
          reason_code: 'provider_lookup_retryable',
        },
        source: {
          message_id: 'abc123',
          mailbox: 'accounts@example.test',
          subject: 'Invoice for October',
        },
        reason: {
          code: 'provider_lookup_retryable',
          human_reason: expect.stringContaining('accounting lookup'),
        },
      },
    });
    const bookingEvent = await invoice.book();
    expect((await observe())['transitionsCreated']).toBe(2);
    const settled = await query(held.through);
    expect(settled.items.map((x) => x['transitionKind']).sort()).toEqual(['booked', 'recovery']);
    const booked = settled.items.find((x) => x['transitionKind'] === 'booked')!;
    expect(booked['bookingEventId']).toBe(bookingEvent);
    expect(booked['source']).toMatchObject({
      reason_code: 'booked_verified',
      context: { booking: { amount: '143.0700', currency: 'EUR' } },
    });
    expect((await observe())['transitionsCreated']).toBe(0);
    expect((await query(prior.through)).items[0]).toEqual(held.items[0]);
    const missing = await attentionInvoice(stack, source, String(route['sourceId']));
    missingBooking = await missing.book(false); // a forged name/completed state is insufficient without canonical match evidence
    expect((await observe())['transitionsCreated']).toBe(0);
  });
  it('replays only an explicitly selected verified historical booking and rejects mismatched proof', async () => {
    const previous = await query();
    const request = { ...route, sourceSchemaVersion: 2, bookingEventId: historicalBooking };
    const selected = await stack.post(
      '/v1/operational-attention/observe',
      request,
      stack.cam(randomUUID()),
    );
    expect(selected.status, JSON.stringify(selected.body)).toBe(200);
    expect(selected.body['transitionsCreated']).toBe(1);
    const events = await query(previous.through);
    expect(events.items).toHaveLength(1);
    expect(events.items[0]?.['bookingEventId']).toBe(historicalBooking);
    const replay = await stack.post(
      '/v1/operational-attention/observe',
      request,
      stack.cam(randomUUID()),
    );
    expect(replay.status).toBe(200);
    expect(replay.body['transitionsCreated']).toBe(0);
    expect((await observe())['transitionsCreated']).toBe(0);
    const unproven = await stack.post(
      '/v1/operational-attention/observe',
      { ...request, bookingEventId: missingBooking },
      stack.cam(randomUUID()),
    );
    expect(unproven.status).toBe(404);
    const wrongRoute = { ...route, configurationSha256: 'b'.repeat(64) };
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
      [stack.ids.tenantA, stack.ids.cam, 'operational.attention.observe', wrongRoute],
    );
    const denied = await stack.post(
      '/v1/operational-attention/observe',
      { ...wrongRoute, sourceSchemaVersion: 2, bookingEventId: historicalBooking },
      stack.cam(randomUUID()),
    );
    expect(denied.status).toBe(404);
    const wrongOrigin = await stack.post(
      '/v1/operational-attention/observe',
      { ...differentSource, sourceSchemaVersion: 2, bookingEventId: historicalBooking },
      stack.cam(randomUUID()),
    );
    expect(wrongOrigin.status).toBe(404);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='operational.attention.read'",
      [stack.ids.tenantA, stack.ids.cam],
    );
    expect(
      (await stack.post('/v1/operational-attention/query', route, stack.cam(randomUUID()))).status,
    ).toBe(403);
  });
});
