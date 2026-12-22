import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * Drives the restored mailbox queue commands (migration 20261223000700) through the real
 * HTTP routes and pg-boss queues against a migrated PostgreSQL 17 database: source
 * registration, scan and attachment claims, heartbeats, scan completion with attachment
 * fan-out, fenced attachment admission and attachment completion, with their replays,
 * audit events and the refusals for a non-scanner, another tenant and a non-administrator.
 */
let stack: QueryWaitStack;
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

beforeAll(async () => {
  stack = await startQueryWaitStack({
    project: 'mailbox-queue-' + randomUUID().slice(0, 8),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
}, 300_000);

afterAll(async () => {
  await stack?.stop();
});

describe('mailbox queue delivery on the timestamp baseline', () => {
  it('registers, claims, settles and admits through the scanner routes', async () => {
    const tenantA = stack.ids['tenantA']!;
    const scanner = stack.ids['a2-scanner']!;
    const source = `gmail:${sha(randomUUID())}`;
    const namespace = `mailbox:${randomUUID().slice(0, 8)}`;
    const registration = { source, namespace, checkpointKey: 'inbox', scannerPrincipalId: scanner };

    // Only a tenant administrator registers a source.
    const notAdmin = await stack.post('/v1/mailbox-sources', registration, stack.scanner('reg-x'));
    expect(notAdmin.status).toBe(403);
    expect(notAdmin.body['code']).toBe('permission_denied');
    const registered = await stack.post(
      '/v1/mailbox-sources',
      registration,
      stack.mailboxAdmin('reg'),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    const sourceId = String(registered.body['sourceId']);
    expect(registered.body).toEqual({
      sourceId,
      source,
      namespace,
      checkpointKey: 'inbox',
      scanQueue: `agentdb.discovery.scan.${tenantA}.${sourceId}`,
      attachmentQueue: `agentdb.discovery.attachment.${tenantA}.${sourceId}`,
    });
    const replayed = await stack.post(
      '/v1/mailbox-sources',
      registration,
      stack.mailboxAdmin('reg'),
    );
    expect(replayed.body).toEqual(registered.body);
    const changed = await stack.post(
      '/v1/mailbox-sources',
      { ...registration, checkpointKey: 'other' },
      stack.mailboxAdmin('reg-changed'),
    );
    expect(changed.status).toBe(409);
    const base = `/v1/mailbox-sources/${sourceId}`;

    // Only the registered scanner of the source's tenant claims its deliveries.
    for (const headers of [stack.mailboxAdmin('scan-admin'), stack.bev('scan-foreign')]) {
      const denied = await stack.post(`${base}/scan-claims`, {}, headers);
      expect(denied.status).toBe(403);
      expect(denied.body['code']).toBe('permission_denied');
    }
    const scan = await stack.post(`${base}/scan-claims`, {}, stack.scanner('scan-claim'));
    expect(scan.status, JSON.stringify(scan.body)).toBe(201);
    expect(scan.body).toMatchObject({
      tenantId: tenantA,
      sourceId,
      source,
      namespace,
      checkpointKey: 'inbox',
      kind: 'scan',
      deliveryGeneration: 0,
      checkpointVersion: 0,
      checkpointState: {},
    });
    const scanJob = String(scan.body['jobId']);
    const scanReplay = await stack.post(`${base}/scan-claims`, {}, stack.scanner('scan-claim'));
    expect(scanReplay.status).toBe(201);
    expect(scanReplay.body).toEqual(scan.body);

    const beat = await stack.post(
      `${base}/scans/${scanJob}/heartbeat`,
      { deliveryGeneration: 0 },
      stack.scanner('scan-beat'),
    );
    expect(beat.status, JSON.stringify(beat.body)).toBe(200);
    expect(beat.body).toEqual({ jobId: scanJob, deliveryGeneration: 0 });
    const foreignBeat = await stack.post(
      `${base}/scans/${scanJob}/heartbeat`,
      { deliveryGeneration: 0 },
      stack.bev('scan-beat-foreign'),
    );
    expect(foreignBeat.status).toBe(403);

    const eventId = sha(`event:${sourceId}`);
    const completion = {
      jobId: scanJob,
      deliveryGeneration: 0,
      expectedVersion: 0,
      state: { historyId: '17' },
      attachments: [{ eventId, messageId: 'message-1', attachmentRef: 'attachment-1' }],
    };
    const stale = await stack.post(
      `${base}/scan-completions`,
      { ...completion, expectedVersion: 3 },
      stack.scanner('scan-stale'),
    );
    expect(stale.status).toBe(409);
    expect(stale.body['code']).toBe('version_conflict');
    const settled = await stack.post(
      `${base}/scan-completions`,
      completion,
      stack.scanner('scan-done'),
    );
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body).toEqual({ sourceId, checkpointVersion: 1, attachmentJobsQueued: 1 });
    const settledReplay = await stack.post(
      `${base}/scan-completions`,
      completion,
      stack.scanner('scan-done'),
    );
    expect(settledReplay.body).toEqual(settled.body);
    const checkpoint = await stack.ownerQuery(
      `SELECT version, state FROM core.discovery_checkpoints
        WHERE tenant_id = $1 AND namespace = $2 AND checkpoint_key = 'inbox'`,
      [tenantA, namespace],
    );
    expect(checkpoint.rows).toEqual([{ version: 1, state: { historyId: '17' } }]);

    const attachment = await stack.post(
      `${base}/attachment-claims`,
      {},
      stack.scanner('attachment-claim'),
    );
    expect(attachment.status, JSON.stringify(attachment.body)).toBe(201);
    expect(attachment.body).toMatchObject({
      kind: 'attachment',
      sourceId,
      eventId,
      messageId: 'message-1',
      attachmentRef: 'attachment-1',
      deliveryGeneration: 0,
    });
    const attachmentJob = String(attachment.body['jobId']);
    const attachmentBeat = await stack.post(
      `${base}/attachments/${attachmentJob}/heartbeat`,
      { deliveryGeneration: 0 },
      stack.scanner('attachment-beat'),
    );
    expect(attachmentBeat.status, JSON.stringify(attachmentBeat.body)).toBe(200);
    // Completion requires the admitted intake receipt.
    const early = await stack.post(
      `${base}/attachments/${attachmentJob}/complete`,
      { deliveryGeneration: 0 },
      stack.scanner('attachment-early'),
    );
    expect(early.status).toBe(409);
    expect(early.body['code']).toBe('invalid_transition');

    const uploader = { ...stack, ada: stack.scanner };
    const document = await finalizeArtifactViaApi(uploader, `pdf:${eventId}`, 'mailbox-source');
    const envelope = await finalizeArtifactViaApi(uploader, `mail:${eventId}`, 'mailbox-intake', {
      mediaType: 'application/json',
    });
    const admission = (externalEventId: string) => ({
      namespace,
      sourceArtifactId: document.artifactId,
      contentSha256: document.sha256,
      configurationSha256: 'b'.repeat(64),
      installationId: stack.ids['installationA'],
      inputAttachments: [
        {
          artifactId: document.artifactId,
          sha256: document.sha256,
          byteLength: document.byteLength,
          mediaType: document.mediaType,
        },
      ],
      intake: {
        source,
        externalEventId,
        artifactId: envelope.artifactId,
        artifact: {
          sha256: envelope.sha256,
          byteLength: envelope.byteLength,
          mediaType: envelope.mediaType,
          classification: envelope.classification,
        },
        sourceType: 'mailbox.attachment',
      },
    });
    const mismatched = await stack.post(
      `${base}/attachments/${attachmentJob}/admit`,
      { deliveryGeneration: 0, admission: admission(sha('another event')) },
      stack.scanner('admit-mismatch'),
    );
    expect(mismatched.status).toBe(409);
    expect(mismatched.body['code']).toBe('idempotency_conflict');
    // A mailbox source admits only from its claimed delivery, not the plain route.
    const unfenced = await stack.post(
      '/v1/processing-items/admit',
      admission(eventId),
      stack.scanner('admit-unfenced'),
    );
    expect(unfenced.status).toBe(409);
    expect(unfenced.body['code']).toBe('stale_attempt');
    const admitted = await stack.post(
      `${base}/attachments/${attachmentJob}/admit`,
      { deliveryGeneration: 0, admission: admission(eventId) },
      stack.scanner('admit'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    expect(admitted.body).toMatchObject({ namespace, state: 'queued' });

    const done = await stack.post(
      `${base}/attachments/${attachmentJob}/complete`,
      { deliveryGeneration: 0 },
      stack.scanner('attachment-done'),
    );
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({
      sourceId,
      eventId,
      processingId: admitted.body['processingId'],
    });
    const doneReplay = await stack.post(
      `${base}/attachments/${attachmentJob}/complete`,
      { deliveryGeneration: 0 },
      stack.scanner('attachment-done'),
    );
    expect(doneReplay.body).toEqual(done.body);
    const foreignDone = await stack.post(
      `${base}/attachments/${attachmentJob}/complete`,
      { deliveryGeneration: 0 },
      stack.bev('attachment-foreign'),
    );
    expect(foreignDone.status).toBe(403);

    const events = await stack.ownerQuery(
      `SELECT event_type, actor_principal_id::text AS actor FROM core.events
        WHERE tenant_id = $1 AND payload->>'sourceId' = $2 ORDER BY seq`,
      [tenantA, sourceId],
    );
    expect(events.rows.map((row) => row['event_type'])).toEqual([
      'mailbox.registered',
      'mailbox.scan_claimed',
      'mailbox.scan_settled',
      'mailbox.attachment_claimed',
      'mailbox.attachment_settled',
    ]);
    expect(events.rows.slice(1).every((row) => row['actor'] === scanner)).toBe(true);

    // Processing admission for a registered source needs its live attachment delivery,
    // however the source is spelled (intake acceptance stores it trimmed).
    const fence = (spelling: string) =>
      stack.ownerQuery(
        `SELECT core.require_mailbox_processing_admission(jsonb_build_object(
           'namespace', $3::text, 'intake', jsonb_build_object('source', $2::text,
           'externalEventId', 'not-delivered'), 'tenant', s.t)) AS r
           FROM (SELECT set_config('agentdb.tenant_id', $1, true) AS t) s`,
        [tenantA, spelling, namespace],
      );
    const outcomes: string[] = [];
    for (const spelling of [source, ` ${source}`, `${source} `]) {
      outcomes.push(
        await fence(spelling).then(
          () => 'admitted',
          (error: Error) => error.message,
        ),
      );
    }
    expect(outcomes).toEqual(['stale_attempt', 'stale_attempt', 'stale_attempt']);
  });

  it('grants the mailbox commands to the queue API role only', async () => {
    const granted = await stack.ownerQuery(
      `SELECT p.proname, r.rolname FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        CROSS JOIN LATERAL aclexplode(p.proacl) a
        JOIN pg_roles r ON r.oid = a.grantee
       WHERE n.nspname = 'core' AND a.privilege_type = 'EXECUTE'
         AND (p.proname LIKE 'mailbox\\_%' OR p.proname IN
           ('register_mailbox_queue_source', 'require_mailbox_scanner'))
         AND r.rolname <> 'agentdb_owner'
       ORDER BY 1, 2`,
    );
    const names = granted.rows.map((row) => String(row['proname']));
    expect(new Set(granted.rows.map((row) => row['rolname']))).toEqual(
      new Set(['agentdb_queue_api']),
    );
    expect(names).toHaveLength(14);
    expect(names).not.toContain('require_mailbox_scanner');
    expect(names).not.toContain('mailbox_queue');
  });
});
