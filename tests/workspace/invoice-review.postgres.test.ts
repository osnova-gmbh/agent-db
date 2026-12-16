import { deliverReviewFixture } from './invoice-review-delivery.helpers.ts';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rfc8785 } from '../../packages/contracts/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { admitAttentionProcessing } from './attention-source.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { seedAllocatedUpload } from './artifact-finalize-required.helpers.ts';
let stack: GovernanceStack;
let route: Record<string, unknown>;
let human: string;
let reviewedProcessingId: string;
const pair = generateKeyPairSync('ed25519');
const trust = {
  keyId: 'review-test',
  publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  entraTenantId: randomUUID(),
  botAppId: randomUUID(),
  teamId: randomUUID(),
  channelId: '19:review-test',
  conversationId: '19:review-test',
};
const oid = randomUUID(),
  source = 'gmail:' + '7'.repeat(64),
  priorKeys = process.env['AGENTDB_REVIEW_ATTESTATION_KEYS'];
async function post(path: string, body: unknown) {
  const result = await stack.post(path, body, stack.cam(randomUUID()));
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
async function observe(selected = route) {
  return post('/v1/operational-attention/observe', { ...selected, sourceSchemaVersion: 2 });
}
async function prepare(record: string, selected = route) {
  await observe(selected);
  const page = await post('/v1/operational-attention/query', selected);
  const event = (page['items'] as Record<string, unknown>[])
    .filter((e) => (e['source'] as Record<string, unknown>)['record_reference'] === record)
    .at(-1)!;
  expect(event).toBeDefined();
  return post('/v1/invoice-reviews/prepare', { ...selected, eventId: event['eventId'] });
}
function signed(request: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const p: Record<string, unknown> = {
    schema: 'teams.review.invoke.v1',
    occurred_at: new Date().toISOString(),
    activity_id: randomUUID(),
    entra_tenant_id: trust.entraTenantId,
    actor_object_id: oid,
    actor_mri: '29:human',
    bot_app_id: trust.botAppId,
    team_id: trust.teamId,
    channel_id: trust.channelId,
    conversation_id: trust.conversationId,
    message_id: '123456',
    request_id: request['requestId'],
    nonce: request['nonce'],
    expected_version: request['expectedVersion'],
    verb: 'approve',
    ...extra,
  };
  p['receipt_id'] = createHash('sha256')
    .update(rfc8785([p['entra_tenant_id'], p['bot_app_id'], p['channel_id'], p['activity_id']]))
    .digest('hex');
  const bytes = Buffer.from(rfc8785(p));
  return {
    id: String(p['receipt_id']),
    body: {
      schema: 'teams.review.attestation.v1',
      key_id: trust.keyId,
      payload: bytes.toString('base64url'),
      signature: sign(null, bytes, pair.privateKey).toString('base64url'),
    },
  };
}
async function decide(s: ReturnType<typeof signed>) {
  const result = await stack.post('/v1/invoice-reviews/decide', s.body, stack.cam(s.id));
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
async function held(label: string) {
  const key = 'mail-triage:' + label;
  const state = {
    source,
    message_id: label,
    message_sha256: 'b'.repeat(64),
    scan_generation: 1,
    decision: {
      outcome: 'review',
      reason_code: 'jev_uncertain',
      policy_revision: 'a'.repeat(64),
      input_sha256: 'b'.repeat(64),
    },
  };
  const saved = await stack.post(
    '/v1/discovery-checkpoints',
    { namespace: route['namespace'], key, expectedVersion: 0, state },
    stack.ada(randomUUID()),
  );
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  return { key, state, request: await prepare('intake:' + key) };
}
describe('attested canonical invoice reviews', () => {
  beforeAll(async () => {
    process.env['AGENTDB_REVIEW_ATTESTATION_KEYS'] = JSON.stringify([trust]);
    stack = await startGovernanceStack('invoice_review', 18894, undefined, {
      project: `invoice-governance-owned-${randomUUID().replaceAll('-', '')}`,
      port: await freeResourcePort(),
    });
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'discovery.scan')",
      [stack.ids.tenantA, stack.ids.ada],
    );
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: 'invoice:test-account',
        checkpointKey: 'invoice-reviews',
        scannerPrincipalId: stack.ids.ada,
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    route = {
      namespace: 'invoice:test-account',
      installationId: stack.ids.installationA,
      sourceId: registered.body['sourceId'],
      configurationSha256: 'a'.repeat(64),
      scanGeneration: 1,
    };
    for (const capability of [
      'invoice.review.prepare',
      'invoice.review.consume',
      'operational.attention.read',
      'operational.attention.observe',
    ])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
        [stack.ids.tenantA, stack.ids.cam, capability, route],
      );
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
      [
        stack.ids.tenantA,
        stack.ids.cam,
        'invoice.review.relay',
        {
          ...route,
          attestationKeyId: trust.keyId,
          entraTenantId: trust.entraTenantId,
          botAppId: trust.botAppId,
          teamId: trust.teamId,
          channelId: trust.channelId,
          conversationId: trust.conversationId,
        },
      ],
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),principal_id,'invoice.review.submit',scope FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.relay' AND revoked_at IS NULL",
      [stack.ids.tenantA, stack.ids.cam],
    );
    const principal = await stack.post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://login.microsoftonline.com/' + trust.entraTenantId + '/v2.0',
        subject: oid,
        kind: 'user',
        displayName: 'Review fixture human',
      },
      platformHeaders(randomUUID()),
    );
    expect(principal.status, JSON.stringify(principal.body)).toBe(200);
    human = String(principal.body['principalId']);
    const member = await stack.post(
      '/v1/admin/memberships',
      { tenantId: stack.ids.tenantA, principalId: human, role: 'member' },
      platformHeaders(randomUUID()),
    );
    expect(member.status, JSON.stringify(member.body)).toBe(201);
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
      [stack.ids.tenantA, human, 'invoice.review.decide', route],
    );
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
      [
        stack.ids.tenantA,
        stack.ids.cam,
        'notification.send',
        {
          provider: 'microsoft-teams',
          credentialAccount: 'review-alerts',
          operation: 'notification.send',
        },
      ],
    );
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.execute'",
      [stack.ids.tenantA, stack.ids.cam],
    );
  }, 240000);
  afterAll(async () => {
    if (priorKeys === undefined) delete process.env['AGENTDB_REVIEW_ATTESTATION_KEYS'];
    else process.env['AGENTDB_REVIEW_ATTESTATION_KEYS'] = priorKeys;
    await stack?.stop();
  }, 120000);
  it('protects notification upload content by uploader and tenant while allowing the owner', async () => {
    const content = '{"fixture":"notification-upload-owner"}';
    const foreignContent = '{"fixture":"other-upload-owner"}';
    const sha256 = createHash('sha256').update(content).digest('hex');
    const byteLength = Buffer.byteLength(content);
    const foreignSha256 = createHash('sha256').update(foreignContent).digest('hex');
    const foreignByteLength = Buffer.byteLength(foreignContent);
    const allocate = (digest: string, size: number, headers: Record<string, string>) =>
      stack.post(
        '/v1/artifact-uploads',
        {
          mediaType: 'application/json',
          classification: 'internal',
          sha256: digest,
          byteLength: size,
        },
        headers,
      );
    const owned = await allocate(sha256, byteLength, stack.cam(randomUUID()));
    const sameTenant = await allocate(foreignSha256, foreignByteLength, stack.ada(randomUUID()));
    expect(owned.status, JSON.stringify(owned.body)).toBe(201);
    expect(sameTenant.status, JSON.stringify(sameTenant.body)).toBe(201);
    const otherTenant = await seedAllocatedUpload(stack.ownerQuery, stack.ids.tenantB, {
      sha256: foreignSha256,
      byteLength: foreignByteLength,
      mediaType: 'application/json',
    });
    const put = (uploadId: unknown, body: string, headers: Record<string, string>) =>
      stack.putContent('/v1/artifact-uploads/' + uploadId + '/content', body, headers);
    expect(
      (await put(sameTenant.body['uploadId'], foreignContent, stack.cam(randomUUID()))).status,
    ).toBe(404);
    expect((await put(otherTenant.uploadId, foreignContent, stack.cam(randomUUID()))).status).toBe(
      404,
    );
    expect((await put(otherTenant.uploadId, foreignContent, stack.ada(randomUUID()))).status).toBe(
      404,
    );
    expect((await put(owned.body['uploadId'], content, stack.bev(randomUUID()))).status).toBe(404);
    const written = await put(owned.body['uploadId'], content, stack.cam(randomUUID()));
    expect(written.status, JSON.stringify(written.body)).toBe(200);
    const finalized = await stack.post(
      '/v1/artifact-uploads/' + owned.body['uploadId'] + '/finalize',
      { sha256, byteLength },
      stack.cam(randomUUID()),
    );
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(200);
  });
  it.each(['correct', 'resume'])(
    'local Cogit %s schedules the reviewed PDF exactly once',
    async (decision) => {
      const fixtureSource = 'gmail:' + createHash('sha256').update(randomUUID()).digest('hex');
      const namespace = 'invoice:local-' + decision;
      const sourceResult = await stack.post(
        '/v1/mailbox-sources',
        {
          source: fixtureSource,
          namespace,
          checkpointKey: 'review-local-' + decision,
          scannerPrincipalId: stack.ids.ada,
        },
        stack.mailboxAdmin(randomUUID()),
      );
      expect(sourceResult.status).toBe(201);
      const selected = { ...route, sourceId: sourceResult.body['sourceId'], namespace };
      for (const capability of ['invoice.review.decide', 'invoice.review.consume']) {
        await stack.ownerQuery(
          `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
           VALUES($1,gen_random_uuid(),$2,$3,$4)`,
          [stack.ids.tenantA, stack.ids.cam, capability, selected],
        );
      }
      const admitted = await admitAttentionProcessing(stack, selected, fixtureSource);
      const processingId = admitted.item['processingId'];
      await stack.ownerQuery(
        "UPDATE core.processing_items SET state='review_required',reason_code='invoice_schema_invalid' WHERE tenant_id=$1 AND processing_id=$2",
        [stack.ids.tenantA, processingId],
      );
      const invoice = {
        supplier: 'Fixture Vendor',
        invoiceNumber: 'INV-LOCAL',
        invoiceDate: '2026-10-23',
        grossAmount: '160',
        currency: 'USD',
      };
      if (decision === 'resume') {
        const tenant = stack.ids.tenantA!;
        const schema = 'tenant_t_' + tenant.replaceAll('-', '');
        const invoiceId = randomUUID();
        const specializationId = randomUUID();
        const artifactId = admitted.item['sourceArtifactId'];
        const hash = admitted.item['contentSha256'];
        await stack.ownerQuery(`DO $fixture$ BEGIN
          PERFORM core.begin_request('tenant','${tenant}','${stack.ids.ada}',gen_random_uuid(),gen_random_uuid(),NULL);
          INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES('${tenant}','${schema}') ON CONFLICT DO NOTHING;
          PERFORM core.install_invoice_v1_domain('${tenant}','${schema}');
          INSERT INTO core.agent_specialization_versions(tenant_id,installation_id,specialization_version_id,specialization_key,module_key,version,contract,content_sha256,actor_principal_id)
          VALUES('${tenant}','${stack.ids.installationA}','${specializationId}','fixture.local-resume','cogit.invoice.v1',2,'{}',decode('${hash}','hex'),'${stack.ids.ada}');
          INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES('${tenant}','${invoiceId}','invoice_document',1);
          INSERT INTO ${schema}.invoice_documents(tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,content_sha256,result_artifact_id,result_sha256,supplier,invoice_number,invoice_date,gross_amount,currency,status,extensions,version)
          VALUES('${tenant}','${invoiceId}','${stack.ids.installationA}','${specializationId}','${processingId}','${artifactId}',decode('${hash}','hex'),'${artifactId}',decode('${hash}','hex'),'Fixture Vendor','INV-LOCAL','2026-10-23',160,'USD','review_required','{}',1);
        END $fixture$`);
      }
      const url = '/v1/processing-items/' + String(processingId) + '/invoice-review';
      const denied = await stack.get(url, stack.ada(randomUUID()));
      expect(denied.status, JSON.stringify(denied.body)).toBe(403);
      expect((await stack.get(url, stack.cam(randomUUID()))).status).toBe(403);
      const run = await stack.ownerQuery('SELECT version_id FROM core.runs WHERE run_id=$1', [
        admitted.item['runId'],
      ]);
      await stack.ownerQuery(
        `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
         VALUES($1,gen_random_uuid(),$2,'invoice.review.decide',$3)`,
        [
          stack.ids.tenantA,
          stack.ids.cam,
          { ...selected, localReviewAgentVersionId: run.rows[0]?.['version_id'] },
        ],
      );
      const offer = await stack.get(url, stack.cam(randomUUID()));
      expect(offer).toMatchObject({
        status: 200,
        body: {
          review: {
            expectedVersion: 1,
            allowedDecisions: ['correct', 'resume'],
            targetSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
          },
        },
      });
      const { expectedVersion, targetSha256 } = offer.body['review'] as Record<string, unknown>;
      const body = {
        expectedVersion,
        targetSha256,
        decision,
        ...(decision === 'correct' ? { corrections: invoice } : {}),
      };
      expect(
        (await stack.post(url, { ...body, targetSha256: '0'.repeat(64) }, stack.cam(randomUUID())))
          .status,
      ).toBe(409);
      const key = randomUUID();
      const accepted = await stack.post(url, body, stack.cam(key));
      expect(accepted, JSON.stringify(accepted.body)).toMatchObject({
        status: 200,
        body: { disposition: 'applied', decision },
      });
      expect(await stack.post(url, body, stack.cam(key))).toEqual(accepted);
      expect((await stack.post(url, body, stack.cam(randomUUID()))).status).toBe(409);
      const receipt = await stack.ownerQuery(
        `SELECT l.actor_id,l.source_sha256,l.source_artifact_id,p.state,p.version,p.work_item_id
       FROM core.local_invoice_review_receipts l JOIN core.processing_items p USING(tenant_id,processing_id)
       WHERE l.tenant_id=$1 AND l.processing_id=$2`,
        [stack.ids.tenantA, processingId],
      );
      expect(receipt.rows).toMatchObject([
        {
          actor_id: stack.ids.cam,
          state: 'queued',
          version: 2,
          work_item_id: admitted.item['workItemId'],
          source_sha256: admitted.item['contentSha256'],
          source_artifact_id: admitted.item['sourceArtifactId'],
        },
      ]);
      const worker = await post('/v1/invoice-reviews/query', { ...selected, processingId });
      expect(worker['reviews']).toEqual([
        expect.objectContaining({
          reviewId: accepted.body['reviewId'],
          decision,
          invoice: expect.objectContaining({
            ...invoice,
            grossAmount: decision === 'resume' ? '160.0000' : '160',
          }),
          sourceSha256: admitted.item['contentSha256'],
          sourceArtifactId: admitted.item['sourceArtifactId'],
          processingId,
        }),
      ]);
    },
  );
  it('offers one immutable v3 source, preserves the prior snapshot, and renews expired controls without stranding the hold', async () => {
    await stack.ownerQuery(
      "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup,risk_class,requires_approval) VALUES('microsoft-teams','notification.send',false,true,'low',false) ON CONFLICT DO NOTHING",
    );
    await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
      stack.ids.tenantA,
      'microsoft-teams',
      'review-alerts',
      'review-alerts',
    ]);
    const h = await held('offer-expiry');
    const audit = await post('/v1/operational-attention/query', route);
    const events = audit['items'] as Record<string, unknown>[];
    const original = events.find(
      (e) => (e['source'] as Record<string, unknown>)['record_reference'] === 'intake:' + h.key,
    )!;
    const offer = events.find((e) => e['eventId'] === h.request['offerEventId'])!;
    expect(String(h.request['expiresAt'])).toMatch(/Z$/);
    expect(
      ((offer['source'] as Record<string, unknown>)['review'] as Record<string, unknown>)[
        'expires_at'
      ],
    ).toBe(h.request['expiresAt']);
    expect(offer['source']).toMatchObject({
      schema: 'teams.notification.source.v3',
      review: {
        request_id: h.request['requestId'],
        nonce: h.request['nonce'],
        expected_version: 1,
        verbs: ['approve'],
      },
    });
    const repeated = await post('/v1/invoice-reviews/prepare', {
      ...route,
      eventId: original['eventId'],
    });
    expect(repeated).toEqual(h.request);
    const snapshot = await post('/v1/operational-attention/query', {
      ...route,
      credentialAccount: 'review-alerts',
      through: original['position'],
    });
    expect(
      (snapshot['items'] as Record<string, unknown>[]).some(
        (e) => e['eventId'] === original['eventId'],
      ),
    ).toBe(true);
    const pending = await post('/v1/operational-attention/query', {
      ...route,
      credentialAccount: 'review-alerts',
    });
    expect(
      (pending['items'] as Record<string, unknown>[]).some(
        (e) => e['eventId'] === original['eventId'],
      ),
    ).toBe(false);
    expect(
      (pending['items'] as Record<string, unknown>[]).some(
        (e) => e['eventId'] === offer['eventId'],
      ),
    ).toBe(true);
    await deliverReviewFixture(stack, original['source'] as Record<string, unknown>);
    try {
      await stack.ownerQuery("SELECT core.set_test_clock(core.now()+interval '8 days')");
      const expired = await post('/v1/operational-attention/query', {
        ...route,
        credentialAccount: 'review-alerts',
      });
      expect(
        (expired['items'] as Record<string, unknown>[]).some(
          (e) => e['eventId'] === original['eventId'],
        ),
      ).toBe(true);
      expect(
        (expired['items'] as Record<string, unknown>[]).some(
          (e) => e['eventId'] === offer['eventId'],
        ),
      ).toBe(false);
      expect(await decide(signed(h.request))).toMatchObject({
        disposition: 'rejected',
        reasonCode: 'review_expired',
      });
      const renewed = await post('/v1/invoice-reviews/prepare', {
        ...route,
        eventId: original['eventId'],
      });
      expect(renewed['requestId']).not.toBe(h.request['requestId']);
      expect(
        await post('/v1/invoice-reviews/prepare', { ...route, eventId: original['eventId'] }),
      ).toEqual(renewed);
      const current = await post('/v1/operational-attention/query', {
        ...route,
        credentialAccount: 'review-alerts',
      });
      const ids = (current['items'] as Record<string, unknown>[]).map((e) => e['eventId']);
      expect(ids).toContain(renewed['offerEventId']);
      expect(ids).not.toContain(original['eventId']);
      expect(ids).not.toContain(offer['eventId']);
      await stack.ownerQuery(
        "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.prepare'",
        [stack.ids.tenantA, stack.ids.cam],
      );
      const readerOnly = await post('/v1/operational-attention/query', {
        ...route,
        credentialAccount: 'review-alerts',
      });
      expect(
        (readerOnly['items'] as Record<string, unknown>[]).some(
          (e) => e['eventId'] === original['eventId'],
        ),
      ).toBe(false);
      await stack.ownerQuery(
        "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.prepare'",
        [stack.ids.tenantA, stack.ids.cam],
      );
      const unchanged = (await post('/v1/operational-attention/query', route))['items'] as Record<
        string,
        unknown
      >[];
      expect(unchanged.find((e) => e['eventId'] === original['eventId'])).toEqual(original);
      expect(unchanged.find((e) => e['eventId'] === offer['eventId'])).toEqual(offer);
    } finally {
      await stack.ownerQuery('DELETE FROM core.test_clock');
    }
  });
  it('prepares a canonical v3 card through artifact/action/policy/provider authority without financial grants', async () => {
    const h = await held('v3-delivery');
    const page = await post('/v1/operational-attention/query', route);
    const offer = (page['items'] as Record<string, unknown>[]).find(
      (e) => e['eventId'] === h.request['offerEventId'],
    )!;
    const receipt = await deliverReviewFixture(stack, offer['source'] as Record<string, unknown>);
    expect(receipt.sourceSha256).toBe(offer['sourceSha256']);
    const pending = await post('/v1/operational-attention/query', {
      ...route,
      credentialAccount: 'review-alerts',
    });
    expect(
      (pending['items'] as Record<string, unknown>[]).some(
        (e) => e['eventId'] === offer['eventId'],
      ),
    ).toBe(false);
  }, 90000);
  it('approves exactly one held email, exposes durable pins, and replays once without synthetic hold recovery', async () => {
    const h = await held('approve');
    const click = signed(h.request);
    const result = await decide(click);
    expect(result).toMatchObject({ disposition: 'applied', reasonCode: 'review_accepted' });
    expect(await decide(click)).toEqual(result);
    const proof = await stack.ownerQuery(
      'SELECT attestation FROM core.invoice_review_receipts WHERE tenant_id=$1 AND review_id=$2',
      [stack.ids.tenantA, result['reviewId']],
    );
    expect(proof.rows[0]?.['attestation']).toEqual(click.body);
    const pending = await post('/v1/invoice-reviews/query', { ...route, pendingIntake: true });
    expect(pending['reviews']).toContainEqual(
      expect.objectContaining({
        reviewId: result['reviewId'],
        checkpointKey: h.key,
        checkpointVersion: 1,
        messageSha256: 'b'.repeat(64),
        humanPrincipalId: human,
      }),
    );
    expect(await observe()).toMatchObject({ transitionsCreated: 0 });
    const page = await post('/v1/operational-attention/query', route);
    expect(
      (page['items'] as Record<string, unknown>[]).filter(
        (e) =>
          (e['source'] as Record<string, unknown>)['record_reference'] ===
          'review:' + String(result['reviewId']),
      ),
    ).toHaveLength(1);
    const second = await decide(signed(h.request));
    expect(second).toMatchObject({ disposition: 'rejected', reasonCode: 'review_already_decided' });
  });
  it('records stale and unauthorized human outcomes without admission or queue mutation', async () => {
    const h = await held('stale');
    const changed = await stack.post(
      '/v1/discovery-checkpoints',
      {
        namespace: route['namespace'],
        key: h.key,
        expectedVersion: 1,
        state: { ...h.state, subject: 'Changed' },
      },
      stack.ada(randomUUID()),
    );
    expect(changed.status).toBe(200);
    expect(await decide(signed(h.request))).toMatchObject({
      disposition: 'rejected',
      reasonCode: 'review_stale',
    });
    const forbidden = await held('forbidden');
    expect(
      await decide(signed(forbidden.request, { actor_object_id: randomUUID() })),
    ).toMatchObject({ disposition: 'rejected', reasonCode: 'review_forbidden' });
    expect(
      (await post('/v1/invoice-reviews/query', { ...route, checkpointKey: forbidden.key }))[
        'reviews'
      ],
    ).toEqual([]);
  });
  it('rejects forged signatures and cross-route access before persisting a human receipt', async () => {
    const h = await held('forged');
    const s = signed(h.request);
    s.body.signature = Buffer.alloc(64, 2).toString('base64url');
    const result = await stack.post('/v1/invoice-reviews/decide', s.body, stack.cam(s.id));
    expect(result.status).toBe(403);
    const cross = await stack.post(
      '/v1/invoice-reviews/query',
      { ...route, sourceId: randomUUID(), checkpointKey: h.key },
      stack.cam(randomUUID()),
    );
    expect(cross.status).toBe(403);
    const rows = await stack.ownerQuery(
      'SELECT count(*)::integer n FROM core.invoice_review_receipts WHERE request_id=$1',
      [h.request['requestId']],
    );
    expect(rows.rows[0]?.['n']).toBe(0);
  });
  it('records a full correction and atomically schedules the same work without changing invoice/provider data', async () => {
    const admitted = await admitAttentionProcessing(stack, route, source);
    const id = admitted.item['processingId'];
    reviewedProcessingId = String(id);
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='review_required',reason_code='invoice_schema_invalid' WHERE tenant_id=$1 AND processing_id=$2",
      [stack.ids.tenantA, id],
    );
    const tenant = stack.ids.tenantA!,
      schema = 'tenant_t_' + tenant.replaceAll('-', ''),
      inv = randomUUID(),
      specialization = randomUUID();
    await stack.ownerQuery(`DO $fixture$ BEGIN
      PERFORM core.begin_request('tenant','${tenant}','${stack.ids.ada}',gen_random_uuid(),gen_random_uuid(),NULL);
      INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES('${tenant}','${schema}') ON CONFLICT DO NOTHING;
      PERFORM core.install_invoice_v1_domain('${tenant}','${schema}');
      INSERT INTO core.agent_specialization_versions(tenant_id,installation_id,specialization_version_id,specialization_key,module_key,version,contract,content_sha256,actor_principal_id)
      VALUES('${tenant}','${stack.ids.installationA}','${specialization}','fixture.invoice','cogit.invoice.v1',1,'{}',decode('${admitted.item['contentSha256']}','hex'),'${stack.ids.ada}');
      INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES('${tenant}','${inv}','invoice_document',1);
      INSERT INTO ${schema}.invoice_documents(tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,content_sha256,result_artifact_id,result_sha256,supplier,invoice_number,invoice_date,due_date,gross_amount,net_amount,tax_amount,currency,vat_id,iban,purchase_order_reference,status,extensions,version)
      VALUES('${tenant}','${inv}','${stack.ids.installationA}','${specialization}','${id}','${admitted.item['sourceArtifactId']}',decode('${admitted.item['contentSha256']}','hex'),'${admitted.item['sourceArtifactId']}',decode('${admitted.item['contentSha256']}','hex'),'Original Vendor','OLD','2026-10-22','2026-11-10',160,150,10,'USD','DE123','DE89370400440532013000','PO123','review_required','{}',1);
    END $fixture$`);
    let request = await prepare('processing:' + String(id));
    const originalRequest = request;
    await stack.ownerQuery(
      `UPDATE ${schema}.invoice_documents SET version=version+1 WHERE invoice_id='${inv}'`,
    );
    const invalidated = await post('/v1/operational-attention/query', {
      ...route,
      credentialAccount: 'review-alerts',
    });
    expect(
      (invalidated['items'] as Record<string, unknown>[]).some(
        (e) => e['eventId'] === originalRequest['offerEventId'],
      ),
    ).toBe(false);
    expect(
      await decide(
        signed(originalRequest, {
          verb: 'correct',
          corrections: {
            supplier: 'Vendor',
            invoiceNumber: 'INV1',
            invoiceDate: '2026-10-23',
            grossAmount: '160',
            currency: 'USD',
          },
        }),
      ),
    ).toMatchObject({ disposition: 'rejected', reasonCode: 'review_stale' });
    request = await prepare('processing:' + String(id));
    expect(request['requestId']).not.toBe(originalRequest['requestId']);
    const invoice = {
      supplier: 'Vendor',
      invoiceNumber: 'INV1',
      invoiceDate: '2026-10-23',
      grossAmount: '160',
      currency: 'USD',
    };
    expect(await decide(signed(request, { verb: 'correct', corrections: invoice }))).toMatchObject({
      disposition: 'applied',
    });
    const row = await stack.ownerQuery(
      'SELECT state,version,work_item_id FROM core.processing_items WHERE tenant_id=$1 AND processing_id=$2',
      [stack.ids.tenantA, id],
    );
    expect(row.rows[0]).toMatchObject({
      state: 'queued',
      version: 2,
      work_item_id: admitted.item['workItemId'],
    });
    const review = (await post('/v1/invoice-reviews/query', { ...route, processingId: id }))[
      'reviews'
    ] as Record<string, unknown>[];
    expect(review[0]).toMatchObject({
      invoice: {
        ...invoice,
        dueDate: '2026-11-10',
        netAmount: '150.0000',
        taxAmount: '10.0000',
        vatId: 'DE123',
        iban: 'DE89370400440532013000',
        purchaseOrderReference: 'PO123',
      },
      expectedProcessingVersion: 1,
      sourceArtifactId: admitted.item['sourceArtifactId'],
      sourceSha256: admitted.item['contentSha256'],
    });
  });
  it('retains approved mail after a crash before admission and stops repeating a failed reviewed attempt', async () => {
    const h = await held('crash');
    const result = await decide(signed(h.request));
    const accepted = {
      ...h.state,
      decision: { ...h.state.decision, outcome: 'process', review_id: result['reviewId'] },
    };
    expect(
      (
        await stack.post(
          '/v1/discovery-checkpoints',
          { namespace: route['namespace'], key: h.key, expectedVersion: 1, state: accepted },
          stack.ada(randomUUID()),
        )
      ).status,
    ).toBe(200);
    const pending = (await post('/v1/invoice-reviews/query', { ...route, pendingIntake: true }))[
      'reviews'
    ] as Record<string, unknown>[];
    expect(pending.some((x) => x['reviewId'] === result['reviewId'])).toBe(true);
    expect(
      (
        await stack.post(
          '/v1/discovery-checkpoints',
          {
            namespace: route['namespace'],
            key: h.key,
            expectedVersion: 2,
            state: {
              ...accepted,
              decision: {
                ...accepted.decision,
                outcome: 'review',
                reason_code: 'human_review_pdf_missing',
              },
            },
          },
          stack.ada(randomUUID()),
        )
      ).status,
    ).toBe(200);
    expect(
      (await post('/v1/invoice-reviews/query', { ...route, checkpointKey: h.key }))['reviews'],
    ).toEqual([]);
    expect(
      (
        (await post('/v1/invoice-reviews/query', { ...route, pendingIntake: true }))[
          'reviews'
        ] as Record<string, unknown>[]
      ).some((x) => x['reviewId'] === result['reviewId']),
    ).toBe(false);
  });
  it('persists a signed invalid-input rejection and a finite outcome instead of losing the click', async () => {
    const h = await held('invalid-input');
    const click = signed(h.request, {
      verb: 'correct',
      corrections: {
        supplier: 'Vendor',
        invoiceNumber: 'INV',
        invoiceDate: '2026-02-30',
        grossAmount: '160',
        currency: 'USD',
      },
    });
    const result = await decide(click);
    expect(result).toMatchObject({ disposition: 'rejected', reasonCode: 'review_invalid_input' });
    expect(await decide(click)).toEqual(result);
    const page = await post('/v1/operational-attention/query', route);
    const outcome = (page['items'] as Record<string, unknown>[]).find(
      (e) =>
        (e['source'] as Record<string, unknown>)['record_reference'] ===
        'review:' + String(result['reviewId']),
    );
    expect((outcome?.['source'] as Record<string, unknown>)['context']).toMatchObject({
      reason: { code: 'review_invalid_input' },
    });
  });
  it('rechecks revoked human permission and rejects unsigned internal command impersonation', async () => {
    const h = await held('revoked');
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.decide'",
      [stack.ids.tenantA, human],
    );
    expect(await decide(signed(h.request))).toMatchObject({
      disposition: 'rejected',
      reasonCode: 'review_forbidden',
    });
    const forged = await stack.post(
      '/v1/invoice-reviews/decide',
      {
        keyId: trust.keyId,
        invoke: { request_id: h.request['requestId'], actor_object_id: oid },
        attestationSha256: 'a'.repeat(64),
        inputValid: true,
      },
      stack.cam(randomUUID()),
    );
    expect(forged.status).toBe(403);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.decide'",
      [stack.ids.tenantA, human],
    );
  });
  it('requires released worker ownership, fences stale attempts and corrections, and blocks unresolved action resume', async () => {
    const current = await stack.ownerQuery(
      'SELECT core.processing_item_json(p) AS item FROM core.processing_items p WHERE tenant_id=$1 AND processing_id=$2',
      [stack.ids.tenantA, reviewedProcessingId],
    );
    const admitted = { item: current.rows[0]?.['item'] as Record<string, unknown> };
    const id = reviewedProcessingId;
    const claim = await processingFixture(stack).claim(admitted.item, randomUUID());
    const execution = await stack.post(
      '/v1/worker/attempts/' + claim.attemptId + '/executions',
      { generation: claim.generation },
      stack.workerAttempt(claim.token, randomUUID()),
    );
    expect(execution.status).toBe(201);
    const artifact = await stack.post(
      '/v1/worker/executions/' + execution.body['executionId'] + '/artifacts',
      {
        generation: claim.generation,
        mediaType: 'application/json',
        content: '{"plan":"isolated-review-fixture"}',
      },
      stack.workerAttempt(claim.token, randomUUID()),
    );
    expect(artifact.status).toBe(201);
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='review_required',reason_code='invoice_schema_invalid' WHERE tenant_id=$1 AND processing_id=$2",
      [stack.ids.tenantA, id],
    );
    await observe();
    const unsafePage = await post('/v1/operational-attention/query', route);
    const unsafeEvent = (unsafePage['items'] as Record<string, unknown>[])
      .filter(
        (e) => (e['source'] as Record<string, unknown>)['record_reference'] === 'processing:' + id,
      )
      .at(-1)!;
    expect(
      (
        await stack.post(
          '/v1/invoice-reviews/prepare',
          { ...route, eventId: unsafeEvent['eventId'] },
          stack.cam(randomUUID()),
        )
      ).status,
    ).toBe(409);
    // Restore the active state, then use ordinary settlement to release the worker fence.
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='processing' WHERE tenant_id=$1 AND processing_id=$2",
      [stack.ids.tenantA, id],
    );
    const settled = await stack.post(
      '/v1/worker/attempts/' + claim.attemptId + '/processing-outcome',
      {
        generation: claim.generation,
        outcome: 'review_required',
        reasonCode: 'invoice_schema_invalid',
        resultArtifactId: artifact.body['artifactId'],
      },
      stack.workerAttempt(claim.token, randomUUID()),
    );
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    const released = await stack.ownerQuery(
      'SELECT w.current_attempt_id,a.lifecycle FROM core.work_items w JOIN core.work_attempts a USING(tenant_id,work_item_id) WHERE a.attempt_id=$1',
      [claim.attemptId],
    );
    expect(released.rows[0]).toMatchObject({ current_attempt_id: null, lifecycle: 'failed' });
    const request = await prepare('processing:' + String(id));
    expect(request['allowedVerbs']).toContain('correct');
    // Even an inconsistent held pointer must invalidate an already issued offer/decision.
    await stack.ownerQuery(
      'UPDATE core.work_items SET current_attempt_id=$2 WHERE work_item_id=$1',
      [admitted.item['workItemId'], claim.attemptId],
    );
    expect(await decide(signed(request, { verb: 'resume' }))).toMatchObject({
      disposition: 'rejected',
      reasonCode: 'review_source_changed',
    });
    await stack.ownerQuery(
      'UPDATE core.work_items SET current_attempt_id=NULL WHERE work_item_id=$1',
      [admitted.item['workItemId']],
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'action.execute','{}')",
      [stack.ids.tenantA, stack.ids.worker1],
    );
    await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
      stack.ids.tenantA,
      'test',
      'review-fence',
      'review-fence',
    ]);
    const staleAction = await stack.post(
      '/v1/worker/executions/' + execution.body['executionId'] + '/actions',
      {
        generation: claim.generation,
        provider: 'test',
        credentialAccount: 'review-fence',
        operation: 'succeed',
        idempotencyKey: randomUUID(),
        inputArtifactId: artifact.body['artifactId'],
        inputSha256: artifact.body['sha256'],
      },
      stack.workerAttempt(claim.token, randomUUID()),
    );
    expect(staleAction.status, JSON.stringify(staleAction.body)).toBe(409);
    expect(staleAction.body).toMatchObject({ code: 'stale_attempt' });
    const requeued = await stack.post(
      '/v1/processing-items/' + id + '/requeue',
      {
        expectedVersion: settled.body['version'],
        reasonCode: 'isolated_review_fixture',
      },
      stack.ada(randomUUID()),
    );
    expect(requeued.status, JSON.stringify(requeued.body)).toBe(202);
    const next = await processingFixture(stack).claim(requeued.body, randomUUID());
    const nextExecution = await stack.post(
      '/v1/worker/attempts/' + next.attemptId + '/executions',
      { generation: next.generation },
      stack.workerAttempt(next.token, randomUUID()),
    );
    expect(nextExecution.status).toBe(201);
    const nextArtifact = await stack.post(
      '/v1/worker/executions/' + nextExecution.body['executionId'] + '/artifacts',
      {
        generation: next.generation,
        mediaType: 'application/json',
        content: '{"plan":"isolated-review-fixture-next"}',
      },
      stack.workerAttempt(next.token, randomUUID()),
    );
    expect(nextArtifact.status).toBe(201);
    const action = await stack.post(
      '/v1/worker/executions/' + nextExecution.body['executionId'] + '/actions',
      {
        generation: next.generation,
        provider: 'test',
        credentialAccount: 'review-fence',
        operation: 'succeed',
        idempotencyKey: randomUUID(),
        inputArtifactId: nextArtifact.body['artifactId'],
        inputSha256: nextArtifact.body['sha256'],
      },
      stack.workerAttempt(next.token, randomUUID()),
    );
    expect(action.status, JSON.stringify(action.body)).toBe(201);
    expect(
      await decide(
        signed(request, {
          verb: 'correct',
          corrections: {
            supplier: 'Vendor',
            invoiceNumber: 'INV',
            invoiceDate: '2026-10-23',
            grossAmount: '160',
            currency: 'USD',
          },
        }),
      ),
    ).toMatchObject({ disposition: 'rejected', reasonCode: 'review_financial_action_exists' });
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='review_required',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids.tenantA, action.body['actionId']],
    );
    const paused = await stack.post(
      '/v1/worker/attempts/' + next.attemptId + '/processing-outcome',
      {
        generation: next.generation,
        outcome: 'paused',
        reasonCode: 'awaiting_action',
        awaitedActionId: action.body['actionId'],
        resultArtifactId: nextArtifact.body['artifactId'],
      },
      stack.workerAttempt(next.token, randomUUID()),
    );
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    await observe();
    const page = await post('/v1/operational-attention/query', route);
    const event = (page['items'] as Record<string, unknown>[])
      .filter(
        (e) =>
          (e['source'] as Record<string, unknown>)['record_reference'] ===
          'processing:' + String(id),
      )
      .at(-1)!;
    const denied = await stack.post(
      '/v1/invoice-reviews/prepare',
      { ...route, eventId: event['eventId'] },
      stack.cam(randomUUID()),
    );
    expect(denied.status).toBe(409);
  });
  it('runs approve, correct and resume through the signed queue API', async () => {
    for (const verb of ['approve', 'correct', 'resume'] as const) {
      let request: Record<string, unknown>, processingId: string | undefined;
      let selected = route;
      if (verb === 'approve') request = (await held('review-queue-approve')).request;
      else {
        const processingSource = 'gmail:' + createHash('sha256').update(randomUUID()).digest('hex');
        const registered = await stack.post(
          '/v1/mailbox-sources',
          {
            source: processingSource,
            namespace: route['namespace'],
            checkpointKey: 'review-queue-' + verb,
            scannerPrincipalId: stack.ids.ada,
          },
          stack.mailboxAdmin(randomUUID()),
        );
        expect(registered.status, JSON.stringify(registered.body)).toBe(201);
        selected = { ...route, sourceId: registered.body['sourceId'] };
        await stack.ownerQuery(
          "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),principal_id,capability,scope||jsonb_build_object('sourceId',$3::text) FROM core.capability_grants WHERE tenant_id=$1 AND principal_id IN ($2,$4) AND scope->>'sourceId'=$5 AND revoked_at IS NULL",
          [stack.ids.tenantA, stack.ids.cam, registered.body['sourceId'], human, route['sourceId']],
        );
        const admitted = await admitAttentionProcessing(stack, selected, processingSource);
        processingId = String(admitted.item['processingId']);
        await processingFixture(stack).outcome(
          admitted.item,
          verb === 'resume' ? 'paused' : 'review_required',
          'review-queue-' + verb,
        );
        request = await prepare('processing:' + processingId, selected);
      }
      const invoice = {
        supplier: 'Fixture Vendor',
        invoiceNumber: 'SIGNED-QUEUE',
        invoiceDate: '2026-10-23',
        grossAmount: '160',
        currency: 'USD',
      };
      const input = signed(request, {
        verb,
        ...(verb === 'correct' ? { corrections: invoice } : {}),
      });
      const submit = () =>
        stack.post('/v1/invoice-reviews/invocations', input.body, stack.cam(input.id));
      const accepted = await submit();
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
      expect(accepted.body).toMatchObject({
        receiptId: input.id,
        requestId: request['requestId'],
        state: 'pending',
      });
      const duplicate = await submit();
      expect(duplicate.status).toBe(202);
      expect(duplicate.body).toEqual(accepted.body);

      const claimed = await stack.post(
        '/v1/invoice-reviews/claims',
        selected,
        stack.cam(randomUUID()),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(200);
      expect(claimed.body).toMatchObject({
        invocationId: accepted.body['invocationId'],
        deliveryGeneration: 0,
      });
      expect(
        JSON.parse(Buffer.from(String(claimed.body['bodyBase64']), 'base64').toString()),
      ).toEqual(input.body);
      const disposition = await decide(input);
      expect(disposition).toMatchObject({ decision: verb, disposition: 'applied' });

      const completeKey = randomUUID();
      const complete = () =>
        stack.post(
          '/v1/invoice-reviews/invocations/' + accepted.body['invocationId'] + '/complete',
          { jobId: claimed.body['jobId'], deliveryGeneration: claimed.body['deliveryGeneration'] },
          stack.cam(completeKey),
        );
      const settled = await complete();
      expect(settled.status, JSON.stringify(settled.body)).toBe(200);
      expect(settled.body).toMatchObject({ state: 'decided', reviewId: disposition['reviewId'] });
      const replay = await complete();
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(settled.body);
      expect(await post('/v1/invoice-reviews/queue-health', selected)).toEqual({
        pending: 0,
        active: 0,
        retry: 0,
        failed: 0,
        oldestPendingAt: null,
      });
      const receipts = await stack.ownerQuery(
        'SELECT decision,disposition,invoice FROM core.invoice_review_receipts WHERE tenant_id=$1 AND transport_receipt_id=$2',
        [stack.ids.tenantA, input.id],
      );
      expect(receipts.rows).toHaveLength(1);
      expect(receipts.rows[0]).toMatchObject({ decision: verb, disposition: 'applied' });
      if (verb === 'correct') {
        expect(receipts.rows[0]?.['invoice']).toMatchObject(invoice);
        const consumed = (await post('/v1/invoice-reviews/query', { ...selected, processingId }))[
          'reviews'
        ] as Record<string, unknown>[];
        expect(consumed).toHaveLength(1);
        expect(consumed[0]).toMatchObject({ decision: 'correct', invoice, processingId });
      }
      if (processingId) {
        const state = await stack.ownerQuery(
          'SELECT state FROM core.processing_items WHERE tenant_id=$1 AND processing_id=$2',
          [stack.ids.tenantA, processingId],
        );
        expect(state.rows[0]?.['state']).toBe('queued');
      }
    }
  }, 180000);
  it('durably enqueues one signed invocation under concurrent retries and fences queue ownership through recovery', async () => {
    const h = await held('queue-concurrent'),
      signedInput = signed(h.request);
    const submit = () =>
      stack.post('/v1/invoice-reviews/invocations', signedInput.body, stack.cam(signedInput.id));
    const accepted = await Promise.all([submit(), submit(), submit()]);
    for (const response of accepted) {
      expect(response.status, JSON.stringify(response.body)).toBe(202);
      expect(response.body).toEqual(accepted[0]!.body);
    }
    const ack = accepted[0]!.body;
    expect(ack).toMatchObject({
      receiptId: signedInput.id,
      requestId: h.request['requestId'],
      state: 'pending',
    });
    expect(ack['attestationSha256']).toBe(
      createHash('sha256').update(Buffer.from(signedInput.body.payload, 'base64url')).digest('hex'),
    );
    const counts = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.invoice_review_invocations i JOIN pgboss.job j ON j.id=i.job_id WHERE i.tenant_id=$1 AND i.receipt_id=$2',
      [stack.ids.tenantA, signedInput.id],
    );
    expect(counts.rows[0]?.['n']).toBe(1);
    const changed = JSON.parse(
      Buffer.from(signedInput.body.payload, 'base64url').toString(),
    ) as Record<string, unknown>;
    changed['actor_mri'] = '29:different';
    const changedBytes = Buffer.from(rfc8785(changed));
    expect(
      (
        await stack.post(
          '/v1/invoice-reviews/invocations',
          {
            ...signedInput.body,
            payload: changedBytes.toString('base64url'),
            signature: sign(null, changedBytes, pair.privateKey).toString('base64url'),
          },
          stack.cam(signedInput.id),
        )
      ).status,
    ).toBe(409);
    const claimKeys = [randomUUID(), randomUUID()];
    const claims = await Promise.all(
      claimKeys.map((k) => stack.post('/v1/invoice-reviews/claims', route, stack.cam(k))),
    );
    expect(claims.map((c) => c.status).sort()).toEqual([200, 204]);
    let current = claims.find((c) => c.status === 200)!.body;
    const claimedKey = claimKeys[claims.findIndex((c) => c.status === 200)]!;
    expect(
      (await stack.post('/v1/invoice-reviews/claims', route, stack.cam(claimedKey))).body,
    ).toEqual(current);
    expect(JSON.parse(Buffer.from(String(current['bodyBase64']), 'base64').toString())).toEqual(
      signedInput.body,
    );
    const mutate = (kind: string, k = randomUUID(), claim = current) =>
      stack.post(
        '/v1/invoice-reviews/invocations/' + ack['invocationId'] + '/' + kind,
        { jobId: claim['jobId'], deliveryGeneration: claim['deliveryGeneration'] },
        stack.cam(k),
      );
    expect((await mutate('heartbeat')).status).toBe(200);
    expect((await mutate('complete')).status).toBe(409);
    expect(await post('/v1/invoice-reviews/queue-health', route)).toMatchObject({
      pending: 0,
      active: 1,
      retry: 0,
      failed: 0,
    });
    const retryKey = randomUUID(),
      retried = await mutate('retry', retryKey);
    expect(retried.status).toBe(200);
    expect((await mutate('retry', retryKey)).body).toEqual(retried.body);
    expect(
      (await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()))).status,
    ).toBe(204);
    await stack.ownerQuery('UPDATE pgboss.job SET start_after=clock_timestamp() WHERE id=$1', [
      current['jobId'],
    ]);
    const next = await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()));
    expect(next.status).toBe(200);
    expect(next.body['deliveryGeneration']).toBe(1);
    expect((await mutate('heartbeat')).status).toBe(409);
    current = next.body;
    const decided = await decide(signedInput);
    expect(decided).toMatchObject({ disposition: 'applied', reasonCode: 'review_accepted' });
    // Simulate losing the decision response and restarting the host before completion.
    expect((await mutate('retry')).status).toBe(200);
    await stack.ownerQuery('UPDATE pgboss.job SET start_after=clock_timestamp() WHERE id=$1', [
      current['jobId'],
    ]);
    current = (await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()))).body;
    expect(await decide(signedInput)).toEqual(decided);
    const completeKey = randomUUID(),
      complete = await mutate('complete', completeKey);
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    expect(complete.body).toMatchObject({ state: 'decided', reviewId: decided['reviewId'] });
    expect((await mutate('complete', completeKey)).body).toEqual(complete.body);
    expect(await post('/v1/invoice-reviews/queue-health', route)).toEqual({
      pending: 0,
      active: 0,
      retry: 0,
      failed: 0,
      oldestPendingAt: null,
    });
    expect((await submit()).body).toMatchObject({ ...ack, state: 'decided' });
    const receipts = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.invoice_review_receipts WHERE tenant_id=$1 AND transport_receipt_id=$2',
      [stack.ids.tenantA, signedInput.id],
    );
    expect(receipts.rows[0]?.['n']).toBe(1);
  });
  it('keeps exhausted review deliveries visible through canonical health and attention, and rejects forged ingress', async () => {
    const h = await held('queue-failed'),
      input = signed(h.request);
    const forged = { ...input.body, signature: Buffer.alloc(64, 2).toString('base64url') };
    expect(
      (await stack.post('/v1/invoice-reviews/invocations', forged, stack.cam(input.id))).status,
    ).toBe(403);
    expect(
      (await stack.post('/v1/invoice-reviews/invocations', input.body, stack.ada(input.id))).status,
    ).toBe(403);
    const accepted = await stack.post(
      '/v1/invoice-reviews/invocations',
      input.body,
      stack.cam(input.id),
    );
    expect(accepted.status).toBe(202);
    // Protection commits with admission, before the worker ever claims the job.
    const fresh = await stack.ownerQuery(
      "SELECT j.state,j.retry_count,j.deletion_seconds,j.keep_until='infinity'::timestamptz AS retained,(j.deletion_seconds>0 AND j.completed_on+j.deletion_seconds*interval '1 second'<clock_timestamp()+interval '30 days') OR (j.state<'active' AND j.keep_until<clock_timestamp()+interval '30 days') AS deletion_eligible FROM pgboss.job j JOIN core.invoice_review_invocations i ON i.job_id=j.id WHERE i.invocation_id=$1",
      [accepted.body['invocationId']],
    );
    expect(fresh.rows[0]).toMatchObject({
      state: 'created',
      retry_count: 0,
      deletion_seconds: 0,
      retained: true,
      deletion_eligible: false,
    });

    expect(
      (
        await stack.post(
          '/v1/invoice-reviews/claims',
          { ...route, sourceId: randomUUID() },
          stack.cam(randomUUID()),
        )
      ).status,
    ).toBe(403);
    const claimed = await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()));
    expect(claimed.status).toBe(200);
    await stack.ownerQuery('UPDATE pgboss.job SET retry_limit=0 WHERE id=$1', [
      claimed.body['jobId'],
    ]);
    const retry = await stack.post(
      '/v1/invoice-reviews/invocations/' + accepted.body['invocationId'] + '/retry',
      { jobId: claimed.body['jobId'], deliveryGeneration: claimed.body['deliveryGeneration'] },
      stack.cam(randomUUID()),
    );
    expect(retry.status, JSON.stringify(retry.body)).toBe(200);
    expect(await post('/v1/invoice-reviews/queue-health', route)).toMatchObject({
      pending: 0,
      active: 0,
      retry: 0,
      failed: 1,
    });
    await observe();
    const page = await post('/v1/operational-attention/query', route);
    expect(
      (page['items'] as Record<string, unknown>[]).some(
        (e) =>
          (e['source'] as Record<string, unknown>)['record_reference'] ===
            'service:invoice-review-queue' &&
          (e['source'] as Record<string, unknown>)['transition_kind'] === 'failure',
      ),
    ).toBe(true);
    const next = await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()));
    expect(next.status).toBe(204);
    expect(await post('/v1/invoice-reviews/queue-health', route)).toMatchObject({ failed: 1 });
    // Simulate a queue created under an older deletion policy; normal access aligns it.
    await stack.queueFixtureQuery(
      'UPDATE pgboss.queue SET deletion_seconds=604800 WHERE name=(SELECT name FROM pgboss.job WHERE id=$1)',
      [claimed.body['jobId']],
    );
    await stack.ownerQuery(
      "UPDATE pgboss.job SET deletion_seconds=604800,keep_until=clock_timestamp()-interval '1 day' WHERE id=$1",
      [claimed.body['jobId']],
    );
    expect(
      (await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()))).status,
    ).toBe(204);
    const policy = await stack.queueFixtureQuery(
      'SELECT q.deletion_seconds FROM pgboss.queue q JOIN pgboss.job j ON j.name=q.name WHERE j.id=$1',
      [claimed.body['jobId']],
    );
    expect(policy.rows[0]?.['deletion_seconds']).toBe(0);
    // Exercise the exact pinned pg-boss deletion predicate after its ordinary seven-day window.
    await stack.ownerQuery(
      "UPDATE pgboss.job SET completed_on=clock_timestamp()-interval '8 days' WHERE id=$1",
      [claimed.body['jobId']],
    );
    const retained = await stack.ownerQuery(
      "SELECT deletion_seconds,keep_until='infinity'::timestamptz AS retained,(deletion_seconds>0 AND completed_on+deletion_seconds*interval '1 second'<clock_timestamp()) OR (state<'active' AND keep_until<clock_timestamp()) AS deletion_eligible FROM pgboss.job WHERE id=$1",
      [claimed.body['jobId']],
    );
    expect(retained.rows[0]).toMatchObject({
      deletion_seconds: 0,
      retained: true,
      deletion_eligible: false,
    });
    const path = '/v1/invoice-reviews/invocations/' + accepted.body['invocationId'] + '/redrive';
    const body = {
      jobId: claimed.body['jobId'],
      deliveryGeneration: claimed.body['deliveryGeneration'],
      reasonCode: 'fixture_transport_recovered',
    };
    const forbiddenRedrive = await stack.post(path, body, stack.cam(randomUUID()));
    expect(forbiddenRedrive.status, JSON.stringify(forbiddenRedrive.body)).toBe(403);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),principal_id,'invoice.review.redrive',scope FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.review.relay' AND revoked_at IS NULL",
      [stack.ids.tenantA, stack.ids.cam],
    );
    expect(
      (await stack.post(path, { ...body, deliveryGeneration: 123 }, stack.cam(randomUUID())))
        .status,
    ).toBe(409);
    const keys = [randomUUID(), randomUUID()],
      attempts = await Promise.all(keys.map((k) => stack.post(path, body, stack.cam(k))));
    expect(attempts.map((x) => x.status).sort()).toEqual([202, 409]);
    const successful = attempts.findIndex((x) => x.status === 202),
      redriven = attempts[successful]!.body;
    expect(redriven).toMatchObject({
      invocationId: accepted.body['invocationId'],
      receiptId: input.id,
      state: 'pending',
      deliveryGeneration: 0,
      redriveNumber: 1,
    });
    expect(redriven['jobId']).not.toBe(claimed.body['jobId']);
    const successor = await stack.ownerQuery(
      "SELECT state,retry_count,deletion_seconds,keep_until='infinity'::timestamptz AS retained FROM pgboss.job WHERE id=$1",
      [redriven['jobId']],
    );
    expect(successor.rows[0]).toMatchObject({
      state: 'created',
      retry_count: 0,
      deletion_seconds: 0,
      retained: true,
    });

    expect((await stack.post(path, body, stack.cam(keys[successful]!))).body).toEqual(redriven);
    const old = await stack.ownerQuery('SELECT state,retry_count FROM pgboss.job WHERE id=$1', [
      claimed.body['jobId'],
    ]);
    expect(old.rows[0]).toMatchObject({ state: 'failed', retry_count: 0 });
    expect(
      (await stack.post(path, { ...body, jobId: redriven['jobId'] }, stack.cam(randomUUID())))
        .status,
    ).toBe(409);
    const resumed = await stack.post('/v1/invoice-reviews/claims', route, stack.cam(randomUUID()));
    expect(resumed.status).toBe(200);
    expect(resumed.body).toMatchObject({ jobId: redriven['jobId'], deliveryGeneration: 0 });
    const oldHeartbeat = await stack.post(
      '/v1/invoice-reviews/invocations/' + accepted.body['invocationId'] + '/heartbeat',
      { jobId: claimed.body['jobId'], deliveryGeneration: 0 },
      stack.cam(randomUUID()),
    );
    expect(oldHeartbeat.status).toBe(404);
    const result = await decide(input);
    expect(result['disposition']).toBe('applied');
    expect(
      (
        await stack.post(
          '/v1/invoice-reviews/invocations/' + accepted.body['invocationId'] + '/complete',
          { jobId: redriven['jobId'], deliveryGeneration: 0 },
          stack.cam(randomUUID()),
        )
      ).status,
    ).toBe(200);
    expect(await post('/v1/invoice-reviews/queue-health', route)).toMatchObject({
      failed: 0,
      pending: 0,
      active: 0,
      retry: 0,
    });
    await observe();
    const recovery = await post('/v1/operational-attention/query', route);
    expect(
      (recovery['items'] as Record<string, unknown>[]).some(
        (e) =>
          (e['source'] as Record<string, unknown>)['record_reference'] ===
            'service:invoice-review-queue' &&
          (e['source'] as Record<string, unknown>)['transition_kind'] === 'recovery',
      ),
    ).toBe(true);
    const audit = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE tenant_id=$1 AND type_key='invoice.review.redriven' AND payload->>'invocationId'=$2",
      [stack.ids.tenantA, accepted.body['invocationId']],
    );
    expect(audit.rows[0]?.['n']).toBe(1);
  });
});
