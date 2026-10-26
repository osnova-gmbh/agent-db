import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { platformHeaders, tenantHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { expectCanonicalTimeline } from './event-timeline-assertions.helpers.ts';

interface TimelineItem {
  eventId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  objectLinks: Array<{ objectId: string; roleName: string }>;
  redaction: {
    policyVersion: number;
    payloadRedacted: boolean;
    linksRedacted: boolean;
    payloadArtifactRedacted: boolean;
    digest: string;
  };
}

function timelineItems(body: Record<string, unknown>): TimelineItem[] {
  expectCanonicalTimeline(body);
  return body['items'] as TimelineItem[];
}

describe('authorized event timeline projection', () => {
  let stack: QueryWaitStack;
  let caseId: string;
  let taskId: string;
  let artifactId: string;
  let visibleEventId: string;
  let restrictedEventId: string;
  let unsupportedRetentionEventId: string;
  let readerId: string;
  let readerHeaders: (key: string) => Record<string, string>;
  let adminHeaders: (key: string) => Record<string, string>;

  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: 'agentdb-ws1-event-timeline-projection',
      port: 55498,
      adminPort: 18098,
    });

    const opened = await stack.post(
      '/v1/cases',
      { title: 'Authorized timeline case' },
      stack.ada('timeline-case'),
    );
    expect(opened.status).toBe(201);
    caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Authorized timeline task' },
      stack.ada('timeline-task'),
    );
    expect(task.status).toBe(201);
    taskId = String(task.body['taskId']);

    const reader = await stack.post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://idp.example',
        subject: 'cam',
        kind: 'user',
        displayName: 'Timeline reader',
      },
      platformHeaders('timeline-reader-principal'),
    );
    expect([200, 201]).toContain(reader.status);
    readerId = String(reader.body['principalId']);
    const admin = await stack.post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://idp.example',
        subject: 'frozen',
        kind: 'user',
        displayName: 'Timeline administrator',
      },
      platformHeaders('timeline-admin-principal'),
    );
    expect([200, 201]).toContain(admin.status);
    const readerMembership = await stack.post(
      '/v1/admin/memberships',
      { tenantId: stack.ids.tenantA, principalId: readerId, role: 'viewer' },
      platformHeaders('timeline-reader-membership'),
    );
    expect(readerMembership.status).toBe(201);
    const adminMembership = await stack.post(
      '/v1/admin/memberships',
      {
        tenantId: stack.ids.tenantA,
        principalId: admin.body['principalId'],
        role: 'tenant_admin',
      },
      platformHeaders('timeline-admin-membership'),
    );
    expect(adminMembership.status).toBe(201);
    readerHeaders = (key) => tenantHeaders('https://idp.example', 'cam', stack.ids.tenantA, key);
    adminHeaders = (key) => tenantHeaders('https://idp.example', 'frozen', stack.ids.tenantA, key);

    artifactId = randomUUID();
    visibleEventId = randomUUID();
    restrictedEventId = randomUUID();
    unsupportedRetentionEventId = randomUUID();
    const artifactSha = createHash('sha256').update(artifactId).digest('hex');
    const requestId = randomUUID();
    const correlationId = randomUUID();
    await stack.ownerQuery(
      `BEGIN;
       INSERT INTO core.artifacts (
         tenant_id, artifact_id, sha256, byte_length, media_type, classification,
         classification_registry_version
       ) VALUES (
         '${stack.ids.tenantA}', '${artifactId}', decode('${artifactSha}', 'hex'), 32,
         'application/octet-stream', 'internal', 1
       );
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${stack.ids.tenantA}', '${artifactId}', 'artifact', 1, NULL);
       INSERT INTO core.capability_grants (
         tenant_id, grant_id, principal_id, capability, scope
       ) VALUES (
         '${stack.ids.tenantA}', '${randomUUID()}', '${readerId}', 'object.events.read',
         jsonb_build_object(
           'objectId', '${artifactId}',
           'purpose', 'audit',
           'maxClassification', 'confidential',
           'validUntil', (clock_timestamp() + interval '1 hour')::text
         )
       );
       SELECT core.begin_request(
         'tenant', '${stack.ids.tenantA}', '${stack.ids.ada}', '${requestId}', '${correlationId}', NULL
       );
       SELECT core.append_event_attributed(
         '${stack.ids.tenantA}', '${visibleEventId}', 'artifact.finalized', 1,
         jsonb_build_object(
           'artifactId', '${artifactId}',
           'caseId', '${caseId}',
           'taskId', '${taskId}',
           'marker', 'visible'
         ),
         jsonb_build_array(
           jsonb_build_object('objectId', '${artifactId}', 'roleName', 'subject'),
           jsonb_build_object('objectId', '${caseId}', 'roleName', 'context'),
           jsonb_build_object('objectId', '${taskId}', 'roleName', 'context')
         ),
         jsonb_build_array(
           jsonb_build_object(
             'streamId', core.tenant_audit_stream_id('${stack.ids.tenantA}'),
             'streamKey', 'tenant-audit'
           ),
           jsonb_build_object('streamId', '${caseId}', 'streamKey', 'case:${caseId}'),
           jsonb_build_object('streamId', '${taskId}', 'streamKey', 'task:${taskId}')
         ),
         'confidential', 1, 1, 1, NULL, 'timeline-visible', NULL, NULL,
         '2026-01-02T05:04:05.123456+02:00'::timestamptz
       );
       SELECT core.append_event_attributed(
         '${stack.ids.tenantA}', '${restrictedEventId}', 'artifact.finalized', 1,
         jsonb_build_object('artifactId', '${artifactId}', 'marker', 'restricted'),
         jsonb_build_array(
           jsonb_build_object('objectId', '${artifactId}', 'roleName', 'subject'),
           jsonb_build_object('objectId', '${caseId}', 'roleName', 'context')
         ),
         jsonb_build_array(
           jsonb_build_object(
             'streamId', core.tenant_audit_stream_id('${stack.ids.tenantA}'),
             'streamKey', 'tenant-audit'
           ),
           jsonb_build_object('streamId', '${caseId}', 'streamKey', 'case:${caseId}')
         ),
         'restricted', 1, 1, 1, NULL, 'timeline-restricted', NULL, NULL, NULL
       );
       SELECT core.append_event_attributed(
         '${stack.ids.tenantA}', '${unsupportedRetentionEventId}', 'artifact.finalized', 1,
         jsonb_build_object('artifactId', '${artifactId}', 'marker', 'unsupported-retention'),
         jsonb_build_array(
           jsonb_build_object('objectId', '${artifactId}', 'roleName', 'subject'),
           jsonb_build_object('objectId', '${caseId}', 'roleName', 'context')
         ),
         jsonb_build_array(
           jsonb_build_object(
             'streamId', core.tenant_audit_stream_id('${stack.ids.tenantA}'),
             'streamKey', 'tenant-audit'
           ),
           jsonb_build_object('streamId', '${caseId}', 'streamKey', 'case:${caseId}')
         ),
         'internal', 1, 2, 1, NULL, 'timeline-unsupported-retention', NULL, NULL, NULL
       );
       COMMIT;`,
    );
  }, 300_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('redacts hidden object links and provides stable cursor pages and digests', async () => {
    const first = await stack.get(
      `/v1/cases/${caseId}/timeline?limit=1&purpose=audit`,
      stack.ada('timeline-case-first'),
    );
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      scopeKind: 'case',
      scopeId: caseId,
      redactionPolicyVersion: 1,
    });
    expect(timelineItems(first.body)).toHaveLength(1);
    expect(typeof first.body['after']).toBe('string');

    const second = await stack.get(
      `/v1/cases/${caseId}/timeline?limit=1&after=${String(first.body['after'])}&purpose=audit`,
      stack.ada('timeline-case-second'),
    );
    expect(second.status).toBe(200);
    expect(timelineItems(second.body)).toHaveLength(1);
    expect(timelineItems(second.body)[0]?.eventId).not.toBe(timelineItems(first.body)[0]?.eventId);

    const full = await stack.get(
      `/v1/cases/${caseId}/timeline?limit=100&purpose=audit`,
      stack.ada('timeline-case-full'),
    );
    expect(full.status).toBe(200);
    const projected = timelineItems(full.body).find((item) => item.eventId === visibleEventId);
    expect(projected).toBeDefined();
    expect(projected?.occurredAt).toBe('2026-01-02T03:04:05.123456Z');
    expect(timelineItems(full.body).some((item) => item.eventId === restrictedEventId)).toBe(false);
    expect(
      timelineItems(full.body).some((item) => item.eventId === unsupportedRetentionEventId),
    ).toBe(false);
    expect(projected?.payload).toMatchObject({ caseId, taskId, marker: 'visible' });
    expect(projected?.payload).not.toHaveProperty('artifactId');
    expect(projected?.objectLinks.map((link) => link.objectId)).not.toContain(artifactId);
    expect(projected?.redaction).toMatchObject({
      policyVersion: 1,
      payloadRedacted: true,
      linksRedacted: true,
      payloadArtifactRedacted: false,
    });
    expect(projected?.redaction.digest).toMatch(/^[0-9a-f]{64}$/);

    const repeated = await stack.get(
      `/v1/cases/${caseId}/timeline?limit=100&purpose=audit`,
      stack.ada('timeline-case-repeat'),
    );
    const repeatedItem = timelineItems(repeated.body).find(
      (item) => item.eventId === visibleEventId,
    );
    expect(repeatedItem?.redaction.digest).toBe(projected?.redaction.digest);

    const taskTimeline = await stack.get(
      `/v1/tasks/${taskId}/timeline?purpose=audit`,
      stack.ada('timeline-task-full'),
    );
    expect(taskTimeline.status).toBe(200);
    expect(taskTimeline.body).toMatchObject({ scopeKind: 'task', scopeId: taskId });
    expect(timelineItems(taskTimeline.body).some((item) => item.eventId === visibleEventId)).toBe(
      true,
    );
  }, 120_000);

  it('limits object timelines to active purpose-bound grants without sibling leakage', async () => {
    const objectTimeline = await stack.get(
      `/v1/objects/${artifactId}/timeline?purpose=audit`,
      readerHeaders('timeline-object'),
    );
    expect(objectTimeline.status).toBe(200);
    expect(objectTimeline.body).toMatchObject({
      scopeKind: 'object',
      scopeId: artifactId,
      redactionPolicyVersion: 1,
    });
    const projected = timelineItems(objectTimeline.body).find(
      (item) => item.eventId === visibleEventId,
    );
    expect(projected).toBeDefined();
    expect(
      timelineItems(objectTimeline.body).some((item) => item.eventId === restrictedEventId),
    ).toBe(false);
    expect(projected?.payload).toMatchObject({ artifactId, marker: 'visible' });
    expect(projected?.payload).not.toHaveProperty('caseId');
    expect(projected?.payload).not.toHaveProperty('taskId');
    expect(projected?.objectLinks).toEqual([{ objectId: artifactId, roleName: 'subject' }]);
    expect(projected?.redaction).toMatchObject({
      payloadRedacted: true,
      linksRedacted: true,
    });

    const repeated = await stack.get(
      `/v1/objects/${artifactId}/timeline?purpose=audit`,
      readerHeaders('timeline-object-repeat'),
    );
    expect(
      timelineItems(repeated.body).find((item) => item.eventId === visibleEventId)?.redaction
        .digest,
    ).toBe(projected?.redaction.digest);

    const wrongPurpose = await stack.get(
      `/v1/objects/${artifactId}/timeline?purpose=export`,
      readerHeaders('timeline-object-purpose'),
    );
    const unknown = await stack.get(
      `/v1/objects/${randomUUID()}/timeline?purpose=audit`,
      readerHeaders('timeline-object-unknown'),
    );
    const otherTenant = await stack.get(
      `/v1/objects/${artifactId}/timeline?purpose=audit`,
      stack.bev('timeline-object-tenant'),
    );
    for (const denied of [wrongPurpose, unknown, otherTenant]) {
      expect(denied.status).toBe(404);
      expect(denied.body['code']).toBe('not_found');
      expect(JSON.stringify(denied.body)).not.toContain(artifactId);
    }

    await stack.ownerQuery(
      `UPDATE core.capability_grants
          SET scope = jsonb_set(scope, '{validUntil}', to_jsonb((clock_timestamp() - interval '1 hour')::text)),
              updated_at = clock_timestamp()
        WHERE tenant_id = $1::uuid
          AND principal_id = $2::uuid
          AND scope ->> 'objectId' = $3::text`,
      [stack.ids.tenantA, readerId, artifactId],
    );
    const expired = await stack.get(
      `/v1/objects/${artifactId}/timeline?purpose=audit`,
      readerHeaders('timeline-object-expired'),
    );
    expect(expired.status).toBe(404);
    expect(expired.body['code']).toBe('not_found');
  }, 120_000);

  it('gates tenant scope and validates purpose without leaking task existence', async () => {
    const tenantTimeline = await stack.get(
      '/v1/tenant/timeline?limit=4096',
      adminHeaders('timeline-tenant-admin'),
    );
    expect(tenantTimeline.status).toBe(200);
    expect(tenantTimeline.body).toMatchObject({
      scopeKind: 'tenant',
      scopeId: stack.ids.tenantA,
      redactionPolicyVersion: 1,
    });
    expect(
      timelineItems(tenantTimeline.body).some((item) => item.eventId === restrictedEventId),
    ).toBe(true);
    expect(
      timelineItems(tenantTimeline.body).some(
        (item) => item.eventId === unsupportedRetentionEventId,
      ),
    ).toBe(false);

    const memberTenant = await stack.get(
      '/v1/tenant/timeline',
      stack.ada('timeline-tenant-member'),
    );
    expect(memberTenant.status).toBe(404);
    expect(memberTenant.body['code']).toBe('not_found');

    const invalidPurpose = await stack.get(
      `/v1/cases/${caseId}/timeline?purpose=INVALID`,
      stack.ada('timeline-invalid-purpose'),
    );
    expect(invalidPurpose.status).toBe(400);
    expect(invalidPurpose.body['code']).toBe('validation_failed');

    const knownCrossTenant = await stack.get(
      `/v1/tasks/${taskId}/timeline`,
      stack.bev('timeline-task-cross-tenant'),
    );
    const unknownTask = await stack.get(
      `/v1/tasks/${randomUUID()}/timeline`,
      stack.bev('timeline-task-unknown'),
    );
    expect(knownCrossTenant.status).toBe(404);
    expect(unknownTask.status).toBe(404);
    expect(knownCrossTenant.body['code']).toBe('not_found');
    expect(unknownTask.body['code']).toBe('not_found');
    expect(knownCrossTenant.body['message']).toBe(unknownTask.body['message']);
  }, 120_000);
});
