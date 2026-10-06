import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  INTERNAL_ATTRIBUTION_HELPERS,
  PRODUCER_FUNCTIONS,
  PUBLIC_COORDINATOR_COMMANDS,
  PUBLIC_TENANT_COMMANDS,
  RETIRED_COORDINATOR_ACTION_COMMANDS,
  allocateUpload,
  eventPayload,
  finalizeUpload,
  finalizeArtifactViaApi,
  latestEventId,
  objectLinks,
  producerUsesLegacyAppend,
  queryCounts,
  recordCompiledContextExact,
  requestHash,
  roleCanExecuteFunction,
  runPlusTaskFlow,
  seedAllocatedUpload,
  seedFinalizedArtifact,
  seedHashOnlyArtifact,
  sha256Hex,
  snapshotCounts,
  startContextEventStack,
  streamPositions,
  withTenantRequest,
  type ContextEventStack,
} from './context-event-producers.helpers.ts';

describe('context attributed event producers (WS1-T05 postgres)', () => {
  let stack: ContextEventStack;

  beforeAll(async () => {
    stack = await startContextEventStack();
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('replaces legacy append_event in all fourteen producer bodies', async () => {
    for (const name of PRODUCER_FUNCTIONS) {
      expect(await producerUsesLegacyAppend(name, undefined, stack)).toBe(false);
    }
  }, 60_000);

  it('rejects unfinalized and hash-only payload artifacts with zero mutations', async () => {
    const tenantId = stack.ids.tenantA;
    const allocSha = sha256Hex('payload-guard-alloc');
    const hashOnlySha = sha256Hex('payload-guard-hash-only');
    const finalizedSha = sha256Hex('payload-guard-finalized');
    const { uploadId } = await seedAllocatedUpload(stack.ownerQuery.bind(stack), tenantId, {
      sha256: allocSha,
    });
    const hashOnlyId = await seedHashOnlyArtifact(
      stack.ownerQuery.bind(stack),
      tenantId,
      hashOnlySha,
    );
    await stack.ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ($1::uuid, $2::uuid, 'artifact', 1, NULL)
       ON CONFLICT DO NOTHING`,
      [tenantId, hashOnlyId],
    );
    const finalized = await seedFinalizedArtifact(stack.ownerQuery.bind(stack), tenantId, {
      sha256: finalizedSha,
    });
    await stack.ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ($1::uuid, $2::uuid, 'artifact', 1, NULL)
       ON CONFLICT (tenant_id, object_id) DO NOTHING`,
      [tenantId, finalized.artifactId],
    );
    const before = await queryCounts(stack, tenantId);

    await expect(
      withTenantRequest(stack, async (client) => {
        const audit = await client.query(
          `SELECT stream_id::text AS id FROM core.event_streams
            WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
          [tenantId],
        );
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, 'artifact.finalized', 1, '{}'::jsonb,
             jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
             jsonb_build_array(jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit')),
             'internal', 1, 1, 1,
             jsonb_build_object('artifactId', $5::text, 'sha256', $6::text, 'byteLength', 32),
             $7::text, NULL, NULL, NULL
           )`,
          [
            tenantId,
            randomUUID(),
            uploadId,
            audit.rows[0]?.['id'],
            uploadId,
            allocSha,
            'cep-unfinalized',
          ],
        );
      }),
    ).rejects.toThrow(/not_found/);

    await expect(
      withTenantRequest(stack, async (client) => {
        const audit = await client.query(
          `SELECT stream_id::text AS id FROM core.event_streams
            WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
          [tenantId],
        );
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, 'artifact.finalized', 1, '{}'::jsonb,
             jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
             jsonb_build_array(jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit')),
             'internal', 1, 1, 1,
             jsonb_build_object('artifactId', $5::text, 'sha256', $6::text, 'byteLength', 32),
             $7::text, NULL, NULL, NULL
           )`,
          [
            tenantId,
            randomUUID(),
            hashOnlyId,
            audit.rows[0]?.['id'],
            hashOnlyId,
            hashOnlySha,
            'cep-hash-only',
          ],
        );
      }),
    ).rejects.toThrow(/not_found/);

    const after = await queryCounts(stack, tenantId);
    expect(after).toEqual(before);

    await withTenantRequest(stack, async (client) => {
      const audit = await client.query(
        `SELECT stream_id::text AS id FROM core.event_streams
          WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
        [tenantId],
      );
      const first = await client.query(
        `SELECT core.append_event_attributed(
           $1::uuid, $2::uuid, 'artifact.finalized', 1, '{}'::jsonb,
           jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
           jsonb_build_array(jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit')),
           'internal', 1, 1, 1,
           jsonb_build_object(
             'artifactId', $5::text, 'sha256', $6::text, 'byteLength', 32, 'mediaType', 'application/octet-stream'
           ),
           $7::text, NULL, NULL, NULL
         ) AS body`,
        [
          tenantId,
          randomUUID(),
          finalized.artifactId,
          audit.rows[0]?.['id'],
          finalized.artifactId,
          finalizedSha,
          'cep-finalized-ok',
        ],
      );
      const replay = await client.query(
        `SELECT core.append_event_attributed(
           $1::uuid, $2::uuid, 'artifact.finalized', 1, '{}'::jsonb,
           jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
           jsonb_build_array(jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit')),
           'internal', 1, 1, 1,
           jsonb_build_object(
             'artifactId', $5::text, 'sha256', $6::text, 'byteLength', 32, 'mediaType', 'application/octet-stream'
           ),
           $7::text, NULL, NULL, NULL
         ) AS body`,
        [
          tenantId,
          randomUUID(),
          finalized.artifactId,
          audit.rows[0]?.['id'],
          finalized.artifactId,
          finalizedSha,
          'cep-finalized-ok',
        ],
      );
      expect(first.rows[0]?.['body']).toMatchObject({ replayed: false });
      expect(replay.rows[0]?.['body']).toMatchObject({ replayed: true });
    });
  }, 120_000);

  it('emits distinct replaced and allocated facts with upload objects', async () => {
    const sha = sha256Hex('replace-pair');
    const firstUpload = randomUUID();
    const secondUpload = randomUUID();
    await allocateUpload(stack, 'cep-alloc-1', sha, firstUpload);
    await allocateUpload(stack, 'cep-alloc-2', sha, secondUpload);

    const replacedId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'artifact.upload.replaced',
      `payload ->> 'uploadId' = '${firstUpload}'`,
    );
    const allocatedSecond = await latestEventId(
      stack,
      stack.ids.tenantA,
      'artifact.upload.allocated',
      `payload ->> 'uploadId' = '${secondUpload}'`,
    );
    expect(replacedId).not.toBe(allocatedSecond);

    const replacedLinks = await objectLinks(stack, stack.ids.tenantA, replacedId);
    expect(replacedLinks).toEqual([{ objectId: firstUpload, roleName: 'subject' }]);
    const allocatedLinks = await objectLinks(stack, stack.ids.tenantA, allocatedSecond);
    expect(allocatedLinks).toEqual([{ objectId: secondUpload, roleName: 'subject' }]);

    const uploadObjects = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.objects
        WHERE tenant_id = $1::uuid AND type_key = 'artifact_upload'
          AND object_id = ANY($2::uuid[])`,
      [stack.ids.tenantA, [firstUpload, secondUpload]],
    );
    expect(Number(uploadObjects.rows[0]?.['n'])).toBe(2);
  }, 60_000);

  it('persists artifact.finalized payload artifact columns on tenant-audit', async () => {
    const sha = sha256Hex('finalize-event');
    const uploadId = randomUUID();
    const artifactId = randomUUID();
    await allocateUpload(stack, 'cep-finalize-alloc', sha, uploadId);
    await finalizeUpload(stack, uploadId, artifactId, sha, 'cep-finalize');

    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'artifact.finalized',
      `payload ->> 'artifactId' = '${artifactId}'`,
    );
    const streams = await streamPositions(stack, stack.ids.tenantA, eventId);
    expect(streams).toHaveLength(1);
    expect(streams[0]?.streamKey).toBe('tenant-audit');

    const row = await stack.ownerQuery(
      `SELECT payload_artifact_id::text, encode(payload_artifact_sha256, 'hex') AS sha,
              payload_artifact_byte_length::int AS bytes, payload_artifact_media_type AS media
         FROM core.events WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(row.rows[0]).toMatchObject({
      payload_artifact_id: artifactId,
      sha,
      bytes: 32,
      media: 'application/octet-stream',
    });
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      expect.arrayContaining([
        { objectId: artifactId, roleName: 'subject' },
        { objectId: uploadId, roleName: 'upload' },
      ]),
    );
  }, 60_000);

  it('attributes action prepare and dispatch on case stream without duplicates', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'cep action case' },
      stack.ada('cep-action-case'),
    );
    const caseId = String(opened.body['caseId']);
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-acct',
        operation: 'succeed',
        idempotencyKey: 'cep-action-op',
        inputSha256: sha256Hex('cep-action-input'),
        caseId,
      },
      stack.ada('cep-action-prep'),
    );
    expect(prepared.status).toBe(201);
    const actionId = String(prepared.body['actionId']);
    const preparedEventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'action.prepared',
      `payload ->> 'actionId' = '${actionId}'`,
    );
    const preparedStreams = (await streamPositions(stack, stack.ids.tenantA, preparedEventId)).map(
      (s) => s.streamKey,
    );
    expect(preparedStreams.sort()).toEqual(['tenant-audit', `case:${caseId}`].sort());

    await stack.dispatchPending();
    const dispatchEventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'action.dispatching',
      `payload ->> 'actionId' = '${actionId}'`,
    );
    const dispatchEntries = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.event_stream_entries WHERE event_id = $1::uuid`,
      [dispatchEventId],
    );
    expect(Number(dispatchEntries.rows[0]?.['n'])).toBe(2);
  }, 120_000);

  it('rolls back manifest create on failpoint without count changes', async () => {
    const tenantId = stack.ids.tenantA;
    const before = await queryCounts(stack, tenantId);
    const manifestId = randomUUID();
    await expect(
      withTenantRequest(
        stack,
        async (client) => {
          await client.query(
            `SELECT core.cmd_create_context_manifest(
               $1::uuid, NULL, 'internal', NULL, 65536, 32, 8192, NULL, $2, $3
             )`,
            [manifestId, 'cep-fail-manifest', Buffer.from('cep-fail-manifest')],
          );
        },
        { failpoint: 'after_attributed_event_insert' },
      ),
    ).rejects.toThrow();
    const after = await queryCounts(stack, tenantId);
    expect(after).toEqual(before);
  }, 60_000);

  it('keeps internal helpers owner-only and preserves public command grants', async () => {
    for (const helper of INTERNAL_ATTRIBUTION_HELPERS) {
      expect(await roleCanExecuteFunction('PUBLIC', helper, undefined, stack.apiConnection)).toBe(
        false,
      );
      expect(
        await roleCanExecuteFunction('agentdb_api', helper, undefined, stack.apiConnection),
      ).toBe(false);
      expect(
        await roleCanExecuteFunction('agentdb_coordinator', helper, undefined, stack.apiConnection),
      ).toBe(false);
    }
    expect(
      await roleCanExecuteFunction(
        'agentdb_api',
        'append_event_attributed',
        undefined,
        stack.apiConnection,
      ),
    ).toBe(true);
    expect(
      await roleCanExecuteFunction(
        'agentdb_coordinator',
        'append_event_attributed',
        undefined,
        stack.apiConnection,
      ),
    ).toBe(true);
    for (const command of PUBLIC_TENANT_COMMANDS) {
      expect(
        await roleCanExecuteFunction('agentdb_api', command, undefined, stack.apiConnection),
      ).toBe(true);
    }
    for (const command of PUBLIC_COORDINATOR_COMMANDS) {
      expect(
        await roleCanExecuteFunction(
          'agentdb_coordinator',
          command,
          undefined,
          stack.apiConnection,
        ),
      ).toBe(true);
      if (command === 'cmd_claim_orphan_artifacts') {
        expect(
          await roleCanExecuteFunction('agentdb_api', command, undefined, stack.apiConnection),
        ).toBe(true);
      }
    }
    for (const command of RETIRED_COORDINATOR_ACTION_COMMANDS) {
      expect(
        await roleCanExecuteFunction(
          'agentdb_coordinator',
          command,
          undefined,
          stack.apiConnection,
        ),
      ).toBe(false);
    }
    expect(stack.actionQueue).toBeDefined();
  }, 60_000);

  it('rejects action admission during freeze while blocking public append and dispatch', async () => {
    const tenantId = stack.ids.tenantA;
    const existing = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-acct',
        operation: 'succeed',
        idempotencyKey: 'cep-freeze-existing',
        inputSha256: sha256Hex('cep-freeze-existing'),
      },
      stack.ada('cep-freeze-existing'),
    );
    expect(existing.status).toBe(201);
    await stack.ownerQuery(`SELECT core.enter_recovery_freeze()`);
    try {
      const prepared = await stack.post(
        '/v1/actions',
        {
          provider: 'test',
          credentialAccount: 'cep-acct',
          operation: 'succeed',
          idempotencyKey: 'cep-freeze-prepare',
          inputSha256: sha256Hex('cep-freeze-prepare'),
        },
        stack.ada('cep-freeze-prepare'),
      );
      expect(prepared.status).toBe(503);
      const denied = await stack.ownerQuery(
        `SELECT count(*)::integer AS n FROM core.actions
         WHERE tenant_id=$1::uuid AND idempotency_key='cep-freeze-prepare'`,
        [tenantId],
      );
      expect(denied.rows[0]?.['n']).toBe(0);

      await expect(
        withTenantRequest(stack, async (client) => {
          const audit = await client.query(
            `SELECT stream_id::text AS id FROM core.event_streams
              WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
            [tenantId],
          );
          await client.query(
            `SELECT core.append_event_attributed(
               $1::uuid, $2::uuid, 'action.prepared', 1, '{}'::jsonb,
               jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
               jsonb_build_array(jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit')),
               'internal', 1, 1, 1,
               NULL, 'cep-freeze-public-append', NULL, NULL, NULL
             )`,
            [tenantId, randomUUID(), existing.body['actionId'], audit.rows[0]?.['id']],
          );
        }),
      ).rejects.toThrow(/permission_denied|recovery freeze/i);

      const beforeDispatch = stack.provider.calls.length;
      await expect(stack.dispatchPending()).rejects.toThrow();
      expect(stack.provider.calls.length).toBe(beforeDispatch);
    } finally {
      await stack.ownerQuery(
        `UPDATE core.recovery_state SET mode = 'active', updated_at = core.now() WHERE state_key = 'singleton'`,
      );
    }
  }, 60_000);

  it('converges concurrent register_resource_object calls to one object row', async () => {
    const tenantId = stack.ids.tenantA;
    const objectId = randomUUID();
    const register = async () => {
      const client = new pg.Client({
        ...stack.apiConnection,
        user: 'agentdb_migrator',
      });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET ROLE agentdb_owner');
        await client.query(
          `SELECT core.register_resource_object($1::uuid, $2::uuid, 'context_item', 1, NULL)`,
          [tenantId, objectId],
        );
        await client.query('COMMIT');
      } finally {
        await client.end();
      }
    };
    await Promise.all([register(), register()]);
    const rows = await stack.ownerQuery(
      `SELECT type_key, type_version, workspace_id IS NULL AS tenant_scoped
         FROM core.objects WHERE tenant_id = $1::uuid AND object_id = $2::uuid`,
      [tenantId, objectId],
    );
    expect(rows.rows).toEqual([{ type_key: 'context_item', type_version: 1, tenant_scoped: true }]);
  }, 60_000);

  it('publishes claim release compatibility for the current schema surface', async () => {
    const row = await stack.ownerQuery(`SELECT core.claim_release_compatibility() AS body`);
    expect(row.rows[0]?.['body']).toEqual({
      productVersion: '0.1.0',
      apiVersion: '0.1.0',
      schemaSurface: '000178__optional_database_modules_release',
      queueSurface: '12.27.0/37',
      sdkSurface: '1/0.1.0',
      claimPayloadVersion: 1,
    });
    const priv = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api', 'core.claim_release_compatibility()', 'EXECUTE') AS api,
              has_function_privilege('agentdb_coordinator', 'core.claim_release_compatibility()', 'EXECUTE') AS coord,
              has_function_privilege('public', 'core.claim_release_compatibility()', 'EXECUTE') AS pub`,
    );
    expect(priv.rows[0]).toMatchObject({ api: false, coord: false, pub: false });
  }, 30_000);

  it('attributes transition, compensate, result, and reconciliation action producers', async () => {
    const tenantId = stack.ids.tenantA;

    const approval = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-approve',
        operation: 'approve_me',
        idempotencyKey: 'cep-approve-op',
        inputSha256: sha256Hex('cep-approve-input'),
      },
      stack.ada('cep-approve-prep'),
    );
    expect(approval.status).toBe(201);
    expect(approval.body['lifecycle']).toBe('awaiting_approval');
    const approvalId = String(approval.body['actionId']);
    await withTenantRequest(
      stack,
      async (client) => {
        await client.query(
          `SELECT core.cmd_transition_action($1::uuid, $2::bigint, 'approved', $3, $4)`,
          [approvalId, approval.body['version'], 'cep-approve-tr', requestHash('cep-approve-tr')],
        );
      },
      { principalId: stack.ids.approver },
    );
    const approvedEventId = await latestEventId(
      stack,
      tenantId,
      'action.approved',
      `payload ->> 'actionId' = '${approvalId}'`,
    );
    expect(await eventPayload(stack, tenantId, approvedEventId)).toMatchObject({
      actionId: approvalId,
      lifecycle: 'approved',
    });
    expect(
      (await streamPositions(stack, tenantId, approvedEventId)).map((s) => s.streamKey),
    ).toEqual(['tenant-audit']);

    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-cancel',
        operation: 'succeed',
        idempotencyKey: 'cep-cancel-op',
        inputSha256: sha256Hex('cep-cancel-input'),
      },
      stack.ada('cep-cancel-prep'),
    );
    const cancelId = String(prepared.body['actionId']);
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_transition_action($1::uuid, $2::bigint, 'cancelled', $3, $4)`,
        [cancelId, prepared.body['version'], 'cep-cancel-tr', requestHash('cep-cancel-tr')],
      );
    });
    const cancelledEventId = await latestEventId(
      stack,
      tenantId,
      'action.cancelled',
      `payload ->> 'actionId' = '${cancelId}'`,
    );
    expect(await eventPayload(stack, tenantId, cancelledEventId)).toMatchObject({
      actionId: cancelId,
      lifecycle: 'cancelled',
    });

    const succeeded = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-comp',
        operation: 'succeed',
        idempotencyKey: 'cep-comp-op',
        inputSha256: sha256Hex('cep-comp-input'),
      },
      stack.ada('cep-comp-prep'),
    );
    const compSourceId = String(succeeded.body['actionId']);
    let compLifecycle = '';
    for (let index = 0; index < 10; index += 1) {
      await stack.dispatchPending();
      const current = await stack.get(
        `/v1/actions/${compSourceId}`,
        stack.ada(`cep-comp-state-${index}`),
      );
      compLifecycle = String(current.body['lifecycle'] ?? '');
      if (compLifecycle === 'succeeded') break;
    }
    expect(compLifecycle).toBe('succeeded');
    const compVersion = Number(
      (await stack.get(`/v1/actions/${compSourceId}`, stack.ada('cep-comp-get'))).body['version'],
    );
    const compensationId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_compensate_action(
           $1::uuid, $2::uuid, $3::bigint, $4, $5, $6
         )`,
        [
          compSourceId,
          compensationId,
          compVersion,
          sha256Hex('cep-comp-new-input'),
          'cep-compensate',
          requestHash('cep-compensate'),
        ],
      );
    });
    const compensatedEventId = await latestEventId(
      stack,
      tenantId,
      'action.compensated',
      `payload ->> 'actionId' = '${compSourceId}'`,
    );
    expect(await eventPayload(stack, tenantId, compensatedEventId)).toMatchObject({
      actionId: compSourceId,
      compensationActionId: compensationId,
    });
    expect(await objectLinks(stack, tenantId, compensatedEventId)).toEqual(
      expect.arrayContaining([
        { objectId: compSourceId, roleName: 'subject' },
        { objectId: compensationId, roleName: 'compensation' },
      ]),
    );

    await stack.dispatchPending();

    const ctx = await runPlusTaskFlow(stack, 'cep-result');
    const resultActionKey = 'cep-result-op';
    const resultAction = (await stack.tenantCommand(stack.ids.ada, tenantId, 'actions.prepare', {
      provider: 'test',
      credentialAccount: 'cep-result',
      operation: 'succeed',
      actionKey: resultActionKey,
      inputSha256: sha256Hex('cep-result-input'),
      executionId: ctx.executionId,
    })) as Record<string, unknown>;
    const resultActionId = String(resultAction['actionId']);
    const resultClaim = await stack.actionQueue!.claim('dispatch');
    expect(resultClaim?.actionId).toBe(resultActionId);
    await stack.actionQueue!.settle(resultClaim!, 'dispatch', 'succeeded');
    const attemptId = resultClaim!.attemptId;
    const generation = resultClaim!.generation;
    const resultEventId = await latestEventId(
      stack,
      tenantId,
      'action.succeeded',
      `payload ->> 'actionId' = '${resultActionId}' AND payload ? 'attemptId'`,
    );
    expect(await eventPayload(stack, tenantId, resultEventId)).toMatchObject({
      actionId: resultActionId,
      attemptId,
      generation,
      executionId: ctx.executionId,
      workItemId: ctx.workItemId,
    });
    expect(
      (await streamPositions(stack, tenantId, resultEventId)).map((s) => s.streamKey).sort(),
    ).toEqual(
      [
        'tenant-audit',
        `case:${ctx.caseId}`,
        `run:${ctx.runId}`,
        `task:${ctx.taskId}`,
        `execution:${ctx.executionId}`,
      ].sort(),
    );
    const resultEvents = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.events
            WHERE tenant_id = $1::uuid AND source_identity = $2`,
          [tenantId, `action:result:${resultActionId}:${attemptId}:${generation}`],
        )
      ).rows[0]?.['n'],
    );
    expect(resultEvents).toBe(1);

    stack.provider.nextDispatch.set('charge:cep-reconcile', 'timeout');
    const reconcilePrep = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'cep-reconcile',
        operation: 'charge',
        idempotencyKey: 'cep-reconcile',
        inputSha256: sha256Hex('cep-reconcile-input'),
      },
      stack.ada('cep-reconcile-prep'),
    );
    await stack.dispatchPending();
    const reconcileActionId = String(reconcilePrep.body['actionId']);
    const reconciliation = await stack.get(
      `/v1/actions/${reconcileActionId}`,
      stack.ada('cep-reconcile-get'),
    );
    // The fetched provider delivery now enters reconciliation directly on an
    // uncertain result; the old explicit transition from `unknown` is obsolete.
    expect(reconciliation.body['lifecycle']).toBe('reconciliation_required');
    stack.provider.nextStatus.set('charge:cep-reconcile', 'not_applied');
    await stack.reconcilePending();
    const reconcileEventId = await latestEventId(
      stack,
      tenantId,
      'action.retry_authorized',
      `payload ->> 'actionId' = '${reconcileActionId}'`,
    );
    expect(await eventPayload(stack, tenantId, reconcileEventId)).toMatchObject({
      actionId: reconcileActionId,
      outcome: 'not_applied',
    });
    expect(String((await eventPayload(stack, tenantId, reconcileEventId))['attemptId'])).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  }, 240_000);

  it('rolls back recordCompiledContext on failpoint without snapshot or stream mutations', async () => {
    const tenantId = stack.ids.tenantA;
    const ctx = await runPlusTaskFlow(stack, 'cep-fail-record');
    const item = await withTenantRequest(stack, async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'evidence', 'cep', 'internal', NULL, NULL, 'fail record item', NULL, $2, $3
         ) AS body`,
        [randomUUID(), 'cep-fail-record-item', requestHash('cep-fail-record-item')],
      );
      return row.rows[0]?.['body'] as Record<string, unknown>;
    });
    const manifestId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, NULL, 'internal', NULL, 65536, 32, 8192, ARRAY[$2::uuid], $3, $4
         )`,
        [manifestId, item['itemId'], 'cep-fail-record-man', Buffer.from('cep-fail-record-man')],
      );
    });
    const rendered = 'cep-fail-record-rendered';
    const art = await finalizeArtifactViaApi(stack, rendered, 'cep-fail-record-art');
    const beforeCounts = await queryCounts(stack, tenantId);
    const beforeSnapshots = await snapshotCounts(stack, tenantId);
    await expect(
      withTenantRequest(
        stack,
        async (client) => {
          const snapshotId = randomUUID();
          await client.query(
            `SELECT core.cmd_record_compiled_context(
               $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 1, 1, $6, 1,
               $7::jsonb, $8::jsonb, NULL, NULL, 12, $9::jsonb, $10, $11
             )`,
            [
              manifestId,
              snapshotId,
              ctx.executionId,
              art.artifactId,
              art.sha256,
              'd'.repeat(64),
              JSON.stringify({ redactedFieldCount: 0, digest: 'e'.repeat(64) }),
              JSON.stringify([{ policyKey: 'default', policyVersion: 1 }]),
              JSON.stringify([
                {
                  itemId: String(item['itemId']),
                  itemVersion: 1,
                  authorityClass: 'evidence',
                  sha256: String(item['sha256']),
                },
              ]),
              'cep-fail-record-key',
              requestHash('cep-fail-record-key'),
            ],
          );
        },
        { failpoint: 'after_attributed_event_insert' },
      ),
    ).rejects.toThrow();
    expect(await queryCounts(stack, tenantId)).toEqual(beforeCounts);
    expect(await snapshotCounts(stack, tenantId)).toEqual(beforeSnapshots);
  }, 120_000);

  it('links artifact-backed context items with classification on tenant-audit', async () => {
    const rendered = 'cep-artifact-context-item';
    const art = await finalizeArtifactViaApi(stack, rendered, 'cep-ctx-art-item');
    const itemId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'evidence', 'cep', 'internal', NULL, NULL, NULL, $2::uuid, $3, $4
         )`,
        [itemId, art.artifactId, 'cep-ctx-art-item', requestHash('cep-ctx-art-item')],
      );
    });
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'context.item.created',
      `payload ->> 'itemId' = '${itemId}'`,
    );
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      expect.arrayContaining([
        { objectId: itemId, roleName: 'subject' },
        { objectId: art.artifactId, roleName: 'artifact' },
      ]),
    );
    const row = await stack.ownerQuery(
      `SELECT classification FROM core.events WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(row.rows[0]?.['classification']).toBe('internal');
  }, 60_000);

  it('attributes legacy compile and manifest create with case context stream', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'cep manifest case' },
      stack.ada('cep-man-case'),
    );
    const caseId = String(opened.body['caseId']);
    const item = await withTenantRequest(stack, async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'user_request', 'cep', 'internal', NULL, NULL, 'manifest item', NULL, $2, $3
         ) AS body`,
        [randomUUID(), 'cep-man-item', requestHash('cep-man-item')],
      );
      return row.rows[0]?.['body'] as Record<string, unknown>;
    });
    const manifestId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, $2::uuid, 'internal', NULL, 65536, 32, 8192, ARRAY[$3::uuid], $4, $5
         )`,
        [manifestId, caseId, item['itemId'], 'cep-man-create', Buffer.from('cep-man-create')],
      );
    });
    const manifestEventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'context.manifest.created',
      `payload ->> 'manifestId' = '${manifestId}'`,
    );
    expect(await objectLinks(stack, stack.ids.tenantA, manifestEventId)).toEqual(
      expect.arrayContaining([
        { objectId: manifestId, roleName: 'subject' },
        { objectId: caseId, roleName: 'context' },
      ]),
    );
    const snapshotId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(`SELECT core.cmd_compile_context_manifest($1::uuid, $2::uuid, $3, $4)`, [
        manifestId,
        snapshotId,
        'cep-man-compile',
        Buffer.from('cep-man-compile'),
      ]);
    });
    const compileEventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'context.snapshot.compiled',
      `payload ->> 'snapshotId' = '${snapshotId}'`,
    );
    expect(await objectLinks(stack, stack.ids.tenantA, compileEventId)).toEqual(
      expect.arrayContaining([
        { objectId: snapshotId, roleName: 'subject' },
        { objectId: manifestId, roleName: 'context' },
        { objectId: caseId, roleName: 'context' },
      ]),
    );
    expect(
      (await streamPositions(stack, stack.ids.tenantA, compileEventId))
        .map((s) => s.streamKey)
        .sort(),
    ).toEqual(['tenant-audit', `case:${caseId}`].sort());
  }, 120_000);

  it('derives case and augments payload for execution-backed tenant prepare on run_plus_task', async () => {
    const ctx = await runPlusTaskFlow(stack, 'cep-exec-action');
    const actionId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_prepare_action(
           $1::uuid, 'test', 'cep-exec', 'succeed', 'cep-exec-action-key', $2,
           NULL, $3::uuid, NULL, NULL, 'cep-exec-prep', $4
         )`,
        [actionId, sha256Hex('cep-exec-input'), ctx.executionId, requestHash('cep-exec-prep')],
      );
    });
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'action.prepared',
      `payload ->> 'actionId' = '${actionId}'`,
    );
    const payload = await eventPayload(stack, stack.ids.tenantA, eventId);
    expect(payload).toMatchObject({
      actionId,
      executionId: ctx.executionId,
      workItemId: ctx.workItemId,
    });
    expect(
      (await streamPositions(stack, stack.ids.tenantA, eventId)).map((s) => s.streamKey).sort(),
    ).toEqual(
      [
        'tenant-audit',
        `case:${ctx.caseId}`,
        `run:${ctx.runId}`,
        `task:${ctx.taskId}`,
        `execution:${ctx.executionId}`,
      ].sort(),
    );
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      expect.arrayContaining([
        { objectId: actionId, roleName: 'subject' },
        { objectId: ctx.caseId, roleName: 'context' },
        { objectId: ctx.runId, roleName: 'run' },
        { objectId: ctx.taskId, roleName: 'task' },
      ]),
    );
  }, 120_000);

  it('rejects cross-case execution-backed prepare with zero mutations', async () => {
    const ctx = await runPlusTaskFlow(stack, 'cep-xcase-action');
    const other = await stack.post(
      '/v1/cases',
      { title: 'other case' },
      stack.ada('cep-xcase-other'),
    );
    const otherCaseId = String(other.body['caseId']);
    const before = await queryCounts(stack, stack.ids.tenantA);
    await expect(
      withTenantRequest(stack, async (client) => {
        await client.query(
          `SELECT core.cmd_prepare_action(
             $1::uuid, 'test', 'cep-xcase', 'succeed', 'cep-xcase-key', $2,
             $3::uuid, $4::uuid, NULL, NULL, 'cep-xcase-prep', $5
           )`,
          [
            randomUUID(),
            sha256Hex('cep-xcase-input'),
            otherCaseId,
            ctx.executionId,
            requestHash('cep-xcase-prep'),
          ],
        );
      }),
    ).rejects.toThrow(/case mismatch|validation_failed/);
    expect(await queryCounts(stack, stack.ids.tenantA)).toEqual(before);
  }, 120_000);

  it('records exact compiled context on run_plus_task with full stream matrix and exact bytes', async () => {
    const ctx = await runPlusTaskFlow(stack, 'cep-exact-ctx');
    const item = await withTenantRequest(stack, async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'evidence', 'cep', 'internal', NULL, NULL, 'exact ctx item', NULL, $2, $3
         ) AS body`,
        [randomUUID(), 'cep-exact-item', requestHash('cep-exact-item')],
      );
      return row.rows[0]?.['body'] as Record<string, unknown>;
    });
    const manifestId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, NULL, 'internal', NULL, 65536, 32, 8192, ARRAY[$2::uuid], $3, $4
         )`,
        [manifestId, item['itemId'], 'cep-exact-man', Buffer.from('cep-exact-man')],
      );
    });
    const rendered = 'cep-exact-rendered-bytes';
    const art = await finalizeArtifactViaApi(stack, rendered, 'cep-exact-art');
    const itemVersions = [
      {
        itemId: String(item['itemId']),
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: String(item['sha256']),
      },
    ];
    const { snapshotId } = await recordCompiledContextExact(stack, {
      manifestId,
      renderedArtifactId: art.artifactId,
      renderedSha256: art.sha256,
      itemVersions,
      executionId: ctx.executionId,
    });
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'context.snapshot.compiled',
      `payload ->> 'snapshotId' = '${snapshotId}' AND payload ->> 'recorded' = 'true'`,
    );
    expect(
      (await streamPositions(stack, stack.ids.tenantA, eventId)).map((s) => s.streamKey).sort(),
    ).toEqual(
      [
        'tenant-audit',
        `case:${ctx.caseId}`,
        `run:${ctx.runId}`,
        `task:${ctx.taskId}`,
        `execution:${ctx.executionId}`,
      ].sort(),
    );
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      expect.arrayContaining([
        { objectId: snapshotId, roleName: 'subject' },
        { objectId: manifestId, roleName: 'context' },
        { objectId: ctx.caseId, roleName: 'context' },
        { objectId: ctx.runId, roleName: 'run' },
        { objectId: ctx.taskId, roleName: 'task' },
      ]),
    );
    const payload = await eventPayload(stack, stack.ids.tenantA, eventId);
    expect(payload).toMatchObject({
      snapshotId,
      manifestId,
      executionId: ctx.executionId,
      workItemId: ctx.workItemId,
      recorded: true,
    });
    const row = await stack.ownerQuery(
      `SELECT payload_artifact_id::text, encode(payload_artifact_sha256, 'hex') AS sha,
              payload_artifact_byte_length::int AS bytes
         FROM core.events WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(row.rows[0]).toMatchObject({
      payload_artifact_id: art.artifactId,
      sha: art.sha256,
      bytes: art.byteLength,
    });
    const content = await stack.get(
      `/v1/artifacts/${art.artifactId}/content`,
      stack.ada('cep-exact-get'),
    );
    expect(content.status).toBe(200);
    expect(content.body['content']).toBe(rendered);
  }, 180_000);

  it('rejects cross-case recordCompiledContext with zero snapshot and event mutations', async () => {
    const ctx = await runPlusTaskFlow(stack, 'cep-xcase-ctx');
    const other = await stack.post(
      '/v1/cases',
      { title: 'ctx other' },
      stack.ada('cep-xcase-ctx-other'),
    );
    const otherCaseId = String(other.body['caseId']);
    const item = await withTenantRequest(stack, async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'evidence', 'cep', 'internal', NULL, NULL, 'xcase item', NULL, $2, $3
         ) AS body`,
        [randomUUID(), 'cep-xcase-item', requestHash('cep-xcase-item')],
      );
      return row.rows[0]?.['body'] as Record<string, unknown>;
    });
    const manifestId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, $2::uuid, 'internal', NULL, 65536, 32, 8192, ARRAY[$3::uuid], $4, $5
         )`,
        [manifestId, otherCaseId, item['itemId'], 'cep-xcase-man', Buffer.from('cep-xcase-man')],
      );
    });
    const art = await finalizeArtifactViaApi(stack, 'xcase rendered', 'cep-xcase-art');
    const before = await snapshotCounts(stack, stack.ids.tenantA);
    await expect(
      recordCompiledContextExact(stack, {
        manifestId,
        renderedArtifactId: art.artifactId,
        renderedSha256: art.sha256,
        itemVersions: [
          {
            itemId: String(item['itemId']),
            itemVersion: 1,
            authorityClass: 'evidence',
            sha256: String(item['sha256']),
          },
        ],
        executionId: ctx.executionId,
      }),
    ).rejects.toThrow(/case mismatch|validation_failed/);
    expect(await snapshotCounts(stack, stack.ids.tenantA)).toEqual(before);
  }, 120_000);

  it('dedupes callback delivery with max-length explicit id and derived null delivery', async () => {
    const longKey = 'k'.repeat(256);
    const maxDelivery = 'd'.repeat(256);
    for (const [label, actionKey, deliveryId] of [
      ['explicit-max', longKey, maxDelivery],
      ['derived-null', longKey, null],
    ] as const) {
      stack.provider.nextDispatch.set(`succeed:${actionKey}`, 'timeout');
      const prepared = await stack.post(
        '/v1/actions',
        {
          provider: 'test',
          credentialAccount: `cep-cb-${label}`,
          operation: 'succeed',
          idempotencyKey: actionKey,
          inputSha256: sha256Hex(`cep-cb-${label}`),
        },
        stack.ada(`cep-cb-prep-${label}`),
      );
      expect(prepared.status).toBe(201);
      const actionId = String(prepared.body['actionId']);
      await stack.dispatchPending();
      const beforeEvents = Number(
        (
          await stack.ownerQuery(
            `SELECT count(*)::int AS n FROM core.events
              WHERE tenant_id = $1::uuid AND payload ->> 'actionId' = $2
                AND payload ? 'deliveryId'`,
            [stack.ids.tenantA, actionId],
          )
        ).rows[0]?.['n'],
      );
      const deliveryArg = deliveryId === null ? 'NULL' : `'${deliveryId}'`;
      await stack.ownerQuery(
        `SELECT core.cmd_provider_callback('test', 'cep-cb-${label}', 'succeed', '${actionKey}', ${deliveryArg}, 'succeeded')`,
      );
      await stack.ownerQuery(
        `SELECT core.cmd_provider_callback('test', 'cep-cb-${label}', 'succeed', '${actionKey}', ${deliveryArg}, 'succeeded')`,
      );
      const afterEvents = Number(
        (
          await stack.ownerQuery(
            `SELECT count(*)::int AS n FROM core.events
              WHERE tenant_id = $1::uuid AND payload ->> 'actionId' = $2
                AND payload ? 'deliveryId'`,
            [stack.ids.tenantA, actionId],
          )
        ).rows[0]?.['n'],
      );
      expect(afterEvents - beforeEvents).toBe(1);
      const eventId = await latestEventId(
        stack,
        stack.ids.tenantA,
        'action.succeeded',
        `payload ->> 'actionId' = '${actionId}' AND payload ? 'deliveryId'`,
      );
      const payload = await eventPayload(stack, stack.ids.tenantA, eventId);
      expect(payload['deliveryId']).toBeTruthy();
      expect(String(payload['deliveryId']).length).toBeLessThanOrEqual(256 + 'derived:'.length);
      if (deliveryId !== null) {
        expect(payload['deliveryId']).toBe(deliveryId);
      } else {
        expect(String(payload['deliveryId'])).toMatch(/^derived:[0-9a-f]{64}$/);
      }
      const inbox = Number(
        (
          await stack.ownerQuery(
            `SELECT count(*)::int AS n FROM core.inbox_messages
              WHERE tenant_id = $1::uuid AND message_key = $2`,
            [stack.ids.tenantA, deliveryId ?? payload['deliveryId']],
          )
        ).rows[0]?.['n'],
      );
      expect(inbox).toBe(1);
    }
  }, 180_000);

  it('dedupes orphan claim retries to one retention claim and one event', async () => {
    const tenantId = stack.ids.tenantA;
    const uploadId = randomUUID();
    const sha = sha256Hex('cep-orphan-retry');
    await stack.ownerQuery(
      `INSERT INTO core.artifact_uploads (
         tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
         classification_registry_version, generation, lifecycle, expires_at
       ) VALUES (
         $1::uuid, $2::uuid, $3, decode($4, 'hex'), 32, 'application/octet-stream', 'internal',
         1, 1, 'expired', now() - interval '1 minute'
       )`,
      [tenantId, uploadId, `t/${tenantId}/u/${uploadId}/g/1`, sha],
    );
    const beforeClaims = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.artifact_retention_claims
            WHERE tenant_id = $1::uuid AND upload_id = $2::uuid`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    const beforeEvents = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.events
            WHERE tenant_id = $1::uuid AND type_key = 'artifact.orphan.claimed'
              AND payload ->> 'uploadId' = $2`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    await stack.ownerQuery(`SELECT core.cmd_claim_orphan_artifacts(10)`);
    await stack.ownerQuery(`SELECT core.cmd_claim_orphan_artifacts(10)`);
    const afterClaims = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.artifact_retention_claims
            WHERE tenant_id = $1::uuid AND upload_id = $2::uuid`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    const afterEvents = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.events
            WHERE tenant_id = $1::uuid AND type_key = 'artifact.orphan.claimed'
              AND payload ->> 'uploadId' = $2`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    expect(afterClaims - beforeClaims).toBe(1);
    expect(afterEvents - beforeEvents).toBe(1);
  }, 60_000);

  it('converges concurrent orphan claims to one retention claim', async () => {
    const tenantId = stack.ids.tenantA;
    const uploadId = randomUUID();
    const sha = sha256Hex('cep-orphan-concurrent');
    await stack.ownerQuery(
      `INSERT INTO core.artifact_uploads (
         tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
         classification_registry_version, generation, lifecycle, expires_at
       ) VALUES (
         $1::uuid, $2::uuid, $3, decode($4, 'hex'), 32, 'application/octet-stream', 'internal',
         1, 1, 'expired', now() - interval '1 minute'
       )`,
      [tenantId, uploadId, `t/${tenantId}/u/${uploadId}/g/1`, sha],
    );
    const [a, b] = await Promise.all([
      stack.ownerQuery(`SELECT core.cmd_claim_orphan_artifacts(10)`),
      stack.ownerQuery(`SELECT core.cmd_claim_orphan_artifacts(10)`),
    ]);
    expect(a.rows.length).toBeGreaterThan(0);
    expect(b.rows.length).toBeGreaterThan(0);
    const claims = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.artifact_retention_claims
            WHERE tenant_id = $1::uuid AND upload_id = $2::uuid`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    const events = Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.events
            WHERE tenant_id = $1::uuid AND type_key = 'artifact.orphan.claimed'
              AND payload ->> 'uploadId' = $2`,
          [tenantId, uploadId],
        )
      ).rows[0]?.['n'],
    );
    expect(claims).toBe(1);
    expect(events).toBe(1);
  }, 60_000);

  it('commits concurrent reversed stream lock-order appends without deadlock', async () => {
    const tenantId = stack.ids.tenantA;
    const opened = await stack.post(
      '/v1/cases',
      { title: 'cep lock streams' },
      stack.ada('cep-lock-case'),
    );
    const caseId = String(opened.body['caseId']);
    const objA = randomUUID();
    const objB = randomUUID();
    for (const objectId of [objA, objB]) {
      await stack.ownerQuery(
        `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
         VALUES ($1::uuid, $2::uuid, 'context_item', 1, NULL)`,
        [tenantId, objectId],
      );
    }
    const streams = await stack.ownerQuery(
      `SELECT stream_id::text AS id, stream_key
         FROM core.event_streams
        WHERE tenant_id = $1::uuid AND stream_key IN ('tenant-audit', $2)
        ORDER BY stream_key`,
      [tenantId, `case:${caseId}`],
    );
    const auditId = String(streams.rows.find((r) => r['stream_key'] === 'tenant-audit')?.['id']);
    const caseStreamId = String(
      streams.rows.find((r) => r['stream_key'] === `case:${caseId}`)?.['id'],
    );
    const beforeEvents = await queryCounts(stack, tenantId);
    const clientA = new pg.Client({
      ...stack.apiConnection,
      user: 'agentdb_api',
    });
    const clientB = new pg.Client({
      ...stack.apiConnection,
      user: 'agentdb_api',
    });
    await clientA.connect();
    await clientB.connect();
    try {
      const append = async (
        client: pg.Client,
        key: string,
        objectId: string,
        memberships: Array<{ streamId: string; streamKey: string }>,
      ) => {
        await client.query('BEGIN');
        await client.query(
          `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
          [tenantId, stack.ids.ada, randomUUID(), randomUUID()],
        );
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, 'context.item.created', 1,
             jsonb_build_object('probe', $8::text),
             jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
             jsonb_build_array(
               jsonb_build_object('streamId', $4::uuid, 'streamKey', $5::text),
               jsonb_build_object('streamId', $6::uuid, 'streamKey', $7::text)
             ),
             'internal', 1, 1, 1,
             NULL, $8::text, NULL, NULL, NULL
           )`,
          [
            tenantId,
            randomUUID(),
            objectId,
            memberships[0]!.streamId,
            memberships[0]!.streamKey,
            memberships[1]!.streamId,
            memberships[1]!.streamKey,
            key,
          ],
        );
        return client;
      };
      const auditMembership = { streamId: auditId, streamKey: 'tenant-audit' };
      const caseMembership = { streamId: caseStreamId, streamKey: `case:${caseId}` };
      const pendingA = append(clientA, 'cep-lock-a', objA, [auditMembership, caseMembership]).then(
        () => ({ client: clientA, tag: 'a' as const }),
      );
      const pendingB = append(clientB, 'cep-lock-b', objB, [caseMembership, auditMembership]).then(
        () => ({ client: clientB, tag: 'b' as const }),
      );
      const first = await Promise.race([pendingA, pendingB]);
      await first.client.query('COMMIT');
      const second = first.tag === 'a' ? await pendingB : await pendingA;
      await second.client.query('COMMIT');
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
    const afterEvents = await queryCounts(stack, tenantId);
    expect(afterEvents.events - beforeEvents.events).toBe(2);
    expect(afterEvents.positions - beforeEvents.positions).toBe(4);
    expect(afterEvents.links - beforeEvents.links).toBe(2);
    for (const key of ['cep-lock-a', 'cep-lock-b']) {
      const rows = await stack.ownerQuery(
        `SELECT count(*)::int AS n FROM core.events
          WHERE tenant_id = $1::uuid AND idempotency_key = $2`,
        [tenantId, key],
      );
      expect(Number(rows.rows[0]?.['n'])).toBe(1);
    }
  }, 60_000);

  it('avoids deadlock for concurrent reversed context compile and action prepare', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'cep dead case' },
      stack.ada('cep-dead-case'),
    );
    const caseId = String(opened.body['caseId']);
    const item = await withTenantRequest(stack, async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, 'user_request', 'cep', 'internal', NULL, NULL, 'deadlock item', NULL, $2, $3
         ) AS body`,
        [randomUUID(), 'cep-dead-item', requestHash('cep-dead-item')],
      );
      return row.rows[0]?.['body'] as Record<string, unknown>;
    });
    const itemId = String(item['itemId']);
    const manifestId = randomUUID();
    await withTenantRequest(stack, async (client) => {
      await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, $2::uuid, 'internal', NULL, 65536, 32, 8192, ARRAY[$3::uuid], $4, $5
         )`,
        [manifestId, caseId, itemId, 'cep-dead-manifest', Buffer.from('cep-dead-manifest')],
      );
    });

    const clientA = new pg.Client({
      ...stack.apiConnection,
      user: 'agentdb_api',
    });
    const clientB = new pg.Client({
      ...stack.apiConnection,
      user: 'agentdb_api',
    });
    await clientA.connect();
    await clientB.connect();
    try {
      const compile = async (client: pg.Client) => {
        await client.query('BEGIN');
        await client.query(
          `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
          [stack.ids.tenantA, stack.ids.ada, randomUUID(), randomUUID()],
        );
        await client.query(`SELECT core.cmd_compile_context_manifest($1::uuid, $2::uuid, $3, $4)`, [
          manifestId,
          randomUUID(),
          'cep-dead-compile',
          Buffer.from('cep-dead-compile'),
        ]);
        return client;
      };
      const prepare = async (client: pg.Client) => {
        await client.query('BEGIN');
        await client.query(
          `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
          [stack.ids.tenantA, stack.ids.ada, randomUUID(), randomUUID()],
        );
        await client.query(
          `SELECT core.cmd_prepare_action(
             $1::uuid, 'test', 'cep-dead', 'succeed', 'cep-dead-action', $2, $3::uuid, NULL, NULL, NULL, $4, $5
           )`,
          [
            randomUUID(),
            sha256Hex('dead-action'),
            caseId,
            'cep-dead-action-key',
            Buffer.from('cep-dead-action-key'),
          ],
        );
        return client;
      };
      const pendingA = compile(clientA);
      const pendingB = prepare(clientB);
      const first = await Promise.race([pendingA, pendingB]);
      await first.query('COMMIT');
      const second = first === (await pendingA) ? await pendingB : await pendingA;
      await second.query('COMMIT').catch(async () => {
        await second.query('ROLLBACK');
      });
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
  }, 60_000);
});
