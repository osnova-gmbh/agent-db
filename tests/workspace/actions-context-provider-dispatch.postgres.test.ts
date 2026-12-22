import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createCoordinatorCommandPort } from '../../packages/database/src/commands/coordinator.ts';
import { configureActionProviders } from '../../services/agentdb/src/wiring/action-providers.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import { startActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

it('restores actions, context manifests and provider dispatch on the timestamp baseline', async () => {
  const stack = await startActionArtifactStack({
    project: 'actions-context-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const tenantA = stack.ids.tenantA!;
    // AGENTDB_ACTION_PROVIDERS_JSON host configuration through the coordinator command port.
    const commands = createCoordinatorCommandPort({
      query: (text, values) => stack.coordinatorQuery(text, values),
    });
    const operation = (name: string, requiresApproval: boolean, riskClass: string) => ({
      operation: name,
      idempotent: true,
      hasStatusLookup: true,
      requiresApproval,
      riskClass,
    });
    const binding = {
      tenantId: tenantA,
      provider: 'acme',
      credentialAccount: 'ledger',
      resourceKey: 'acme-ledger',
      endpoint: 'http://127.0.0.1:9/acme',
      agentDbBaseUrl: stack.apiBaseUrl(),
      operations: [
        operation('send', true, 'high'),
        operation('notify', false, 'low'),
        operation('compensate', false, 'medium'),
      ],
    };
    const configure = (value: object) =>
      configureActionProviders(commands, createProviderRegistry({}), JSON.stringify([value]), true);
    await configure(binding);
    await configure(binding);
    await expect(
      configure({ ...binding, operations: [operation('send', false, 'high')] }),
    ).rejects.toThrow(/idempotency_conflict/);
    await expect(configure({ ...binding, resourceKey: 'other' })).rejects.toThrow(
      /idempotency_conflict/,
    );
    const configured = await stack.ownerQuery(
      `SELECT (SELECT count(*)::int FROM core.provider_operations WHERE provider='acme') AS ops,
        (SELECT resource_key FROM core.provider_account_resources WHERE tenant_id=$1 AND provider='acme') AS resource`,
      [tenantA],
    );
    expect(configured.rows[0]).toEqual({ ops: 3, resource: 'acme-ledger' });
    // Host configuration is not an API operation.
    const apiConfigure = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api',
        'core.cmd_configure_provider_resource(uuid,text,text,text)','EXECUTE') AS api,
        has_function_privilege('agentdb_coordinator',
        'core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb)','EXECUTE') AS coordinator`,
    );
    expect(apiConfigure.rows[0]).toEqual({ api: false, coordinator: false });

    // Context items, manifests and compiled snapshots.
    const itemKey = randomUUID();
    const itemBody = {
      authorityClass: 'user_request',
      provenance: 'proof',
      classification: 'internal',
      content: 'hello',
    };
    const item = await stack.post('/v1/context-items', itemBody, stack.ada(itemKey));
    expect(item.status, JSON.stringify(item.body)).toBe(201);
    expect(item.body).toMatchObject({
      itemVersion: 1,
      authorityClass: 'user_request',
      sha256: sha256('hello'),
      byteLength: 5,
    });
    expect((await stack.post('/v1/context-items', itemBody, stack.ada(itemKey))).body).toEqual(
      item.body,
    );
    const secret = await stack.post(
      '/v1/context-items',
      { ...itemBody, classification: 'restricted', content: 'restricted text' },
      stack.ada(randomUUID()),
    );
    expect(secret.status).toBe(201);
    const manifest = await stack.post(
      '/v1/context-manifests',
      { maxClassification: 'internal', itemIds: [item.body['itemId'], secret.body['itemId']] },
      stack.ada(randomUUID()),
    );
    expect(manifest.status, JSON.stringify(manifest.body)).toBe(201);
    expect(manifest.body).toMatchObject({ itemCount: 1, byteLength: 5 });
    const manifestId = String(manifest.body['manifestId']);
    const compiled = await stack.post(
      `/v1/context-manifests/${manifestId}/compile`,
      {},
      stack.ada(randomUUID()),
    );
    expect(compiled.status, JSON.stringify(compiled.body)).toBe(200);
    expect(compiled.body).toMatchObject({
      manifestId,
      canonicalUtf8: 'user_request\nproof\nhello',
      sha256: sha256('user_request\nproof\nhello'),
    });
    const foreignCompile = await stack.post(
      `/v1/context-manifests/${manifestId}/compile`,
      {},
      stack.bev(randomUUID()),
    );
    expect(foreignCompile.status).toBe(404);
    const foreignCase = await stack.post(
      '/v1/context-manifests',
      { maxClassification: 'internal', caseId: randomUUID() },
      stack.ada(randomUUID()),
    );
    expect(foreignCase.status).toBe(404);

    // Actions: prepare, approve, reject, cancel, review resolution and compensation.
    const prepare = (op: string, key: string = randomUUID(), input = 'input-' + key) =>
      stack.post(
        '/v1/actions',
        {
          provider: 'acme',
          credentialAccount: 'ledger',
          operation: op,
          idempotencyKey: key,
          inputSha256: sha256(input),
        },
        stack.ada(randomUUID()),
      );
    const actionPath = (body: Record<string, unknown>, verb: string) =>
      `/v1/actions/${String(body['actionId'])}/${verb}`;
    const sendKey = randomUUID();
    const send = await prepare('send', sendKey);
    expect(send.status, JSON.stringify(send.body)).toBe(201);
    expect(send.body).toMatchObject({
      lifecycle: 'awaiting_approval',
      version: 1,
      provider: 'acme',
      operation: 'send',
      requiresApproval: true,
      riskClass: 'high',
      inputSha256: sha256('input-' + sendKey),
    });
    expect((await prepare('send', sendKey)).body).toEqual(send.body);
    expect((await prepare('send', sendKey, 'changed')).body['code']).toBe('idempotency_conflict');
    const unauthorized = await stack.post(
      '/v1/actions',
      {
        provider: 'acme',
        credentialAccount: 'ledger',
        operation: 'send',
        idempotencyKey: randomUUID(),
        inputSha256: sha256('x'),
      },
      stack.approver(randomUUID()),
    );
    expect(unauthorized.status).toBe(403);
    expect(unauthorized.body['code']).toBe('capability_not_installed');
    expect((await prepare('unconfigured')).body['code']).toBe('capability_not_installed');

    // Another tenant's principal cannot see the action at all.
    const foreignCancel = await stack.post(
      actionPath(send.body, 'cancel'),
      { expectedVersion: 1 },
      stack.bev(randomUUID()),
    );
    expect(foreignCancel.status).toBe(404);
    const selfApprove = await stack.post(
      actionPath(send.body, 'approve'),
      { expectedVersion: 1 },
      stack.ada(randomUUID()),
    );
    expect(selfApprove.status).toBe(403);
    expect(selfApprove.body['code']).toBe('permission_denied');
    const stale = await stack.post(
      actionPath(send.body, 'approve'),
      { expectedVersion: 7 },
      stack.approver(randomUUID()),
    );
    expect(stale.body['code']).toBe('version_conflict');
    const approveKey = randomUUID();
    const approved = await stack.post(
      actionPath(send.body, 'approve'),
      { expectedVersion: 1 },
      stack.approver(approveKey),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body).toMatchObject({ lifecycle: 'approved', version: 2 });
    expect(
      (
        await stack.post(
          actionPath(send.body, 'approve'),
          { expectedVersion: 1 },
          stack.approver(approveKey),
        )
      ).body,
    ).toEqual(approved.body);

    const rejectedAction = await prepare('send');
    const rejected = await stack.post(
      actionPath(rejectedAction.body, 'reject'),
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ lifecycle: 'rejected', version: 2 });

    const notify = await prepare('notify');
    expect(notify.body).toMatchObject({ lifecycle: 'prepared', requiresApproval: false });
    const cancelled = await stack.post(
      actionPath(notify.body, 'cancel'),
      { expectedVersion: 1 },
      stack.ada(randomUUID()),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({ lifecycle: 'cancelled', version: 2 });
    const notCompensable = await stack.post(
      actionPath(notify.body, 'compensate'),
      { expectedVersion: 2, inputSha256: sha256('undo') },
      stack.ada(randomUUID()),
    );
    expect(notCompensable.status).toBe(409);
    expect(notCompensable.body['code']).toBe('invalid_transition');

    // Reconciliation can be requested for an uncertain action or, by a tenant administrator,
    // for one in operator review; an action awaiting approval is neither.
    const review = await prepare('send');
    for (const headers of [stack.ada(randomUUID()), stack.mailboxAdmin(randomUUID())]) {
      const refused = await stack.post(
        actionPath(review.body, 'request-reconciliation'),
        { expectedVersion: 1 },
        headers,
      );
      expect(refused.status, JSON.stringify(refused.body)).toBe(409);
      expect(refused.body['code']).toBe('invalid_transition');
    }
    // Once a delivery exhausts its budget the action is in operator review, and only a
    // tenant administrator may resolve it.
    const stuck = await prepare('notify');
    await stack.ownerQuery(
      `SELECT core.queue_project_action_review($1, $2, 'queue_defer_exhausted')`,
      [tenantA, stuck.body['actionId']],
    );
    const member = await stack.post(
      actionPath(stuck.body, 'request-reconciliation'),
      { expectedVersion: 2 },
      stack.ada(randomUUID()),
    );
    expect(member.status, JSON.stringify(member.body)).toBe(403);
    expect(member.body['code']).toBe('permission_denied');
    const resolved = await stack.post(
      actionPath(stuck.body, 'request-reconciliation'),
      { expectedVersion: 2 },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body).toMatchObject({ lifecycle: 'reconciliation_required', version: 3 });
    const events = await stack.ownerQuery(
      `SELECT event_type, count(*)::int AS n FROM core.events WHERE tenant_id=$1
        AND event_type LIKE ANY (ARRAY['action.%','context.%']) GROUP BY event_type ORDER BY 1`,
      [tenantA],
    );
    expect(Object.fromEntries(events.rows.map((r) => [r.event_type, r.n]))).toEqual({
      'action.approved': 1,
      'action.cancelled': 1,
      'action.prepared': 5,
      'action.reconciliation_required': 1,
      'action.rejected': 1,
      'action.review_required': 1,
      'context.item.created': 2,
      'context.manifest.created': 1,
      'context.snapshot.compiled': 1,
    });

    // Provider dispatch credentials: no dispatch authority was minted, so the verifier refuses.
    const dispatch = await stack.get(`/v1/provider-dispatches/${randomUUID()}`, {
      authorization: 'Bearer ' + 'a'.repeat(64),
      'x-agentdb-correlation-id': randomUUID(),
    });
    expect(dispatch.status, JSON.stringify(dispatch.body)).toBe(401);
    expect(dispatch.body['code']).toBe('authentication_required');
    const forged = await stack.post(
      `/v1/provider-dispatches/${randomUUID()}/consume`,
      { generation: 1, inputSha256: sha256('x') },
      { authorization: 'Bearer ' + 'b'.repeat(64), 'x-agentdb-correlation-id': randomUUID() },
    );
    expect(forged.status).toBe(401);
    const unused = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.provider_dispatch_authorities',
    );
    expect(unused.rows[0].n).toBe(0);

    // Approval gate: the action's own actor cannot approve it, even holding action.approve.
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
       VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.approve', '{}'::jsonb)`,
      [tenantA, stack.ids.ada],
    );
    const own = await prepare('send');
    expect(own.status, JSON.stringify(own.body)).toBe(201);
    const ownApproval = await stack.post(
      actionPath(own.body, 'approve'),
      { expectedVersion: 1 },
      stack.ada(randomUUID()),
    );
    expect(ownApproval.status, JSON.stringify(ownApproval.body)).toBe(403);
    expect(ownApproval.body['code']).toBe('permission_denied');
    const otherApproval = await stack.post(
      actionPath(own.body, 'approve'),
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(otherApproval.status, JSON.stringify(otherApproval.body)).toBe(200);

    // Approval gate: an action held by the universal policy path cannot be approved
    // directly; only the policy review may release it.
    const held = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.actions (tenant_id, action_id, action_type, idempotency_key, intent,
         intent_sha256, lifecycle, policy_decision)
       VALUES ($1::uuid, $2::uuid, 'provider.approve', $3,
         jsonb_build_object('provider', 'acme', 'credentialAccount', 'ledger', 'operation', 'send',
           'actorPrincipalId', $4::text, 'inputSha256', $5::text),
         sha256(convert_to($3, 'UTF8')), 'review_required',
         '{"target":{"contractVersion":"universal-policy.v1","targetVersion":"1"}}'::jsonb)`,
      [tenantA, held, 'held-' + held, stack.ids.cam, sha256('held')],
    );
    const heldApproval = await stack.post(
      `/v1/actions/${held}/approve`,
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(heldApproval.body['code'], JSON.stringify(heldApproval.body)).toBe('policy_denied');
    const heldRow = await stack.ownerQuery(
      'SELECT lifecycle, version::int AS version FROM core.actions WHERE action_id = $1::uuid',
      [held],
    );
    expect(heldRow.rows).toEqual([{ lifecycle: 'review_required', version: 1 }]);
  } finally {
    await stack.stop();
  }
}, 180000);
