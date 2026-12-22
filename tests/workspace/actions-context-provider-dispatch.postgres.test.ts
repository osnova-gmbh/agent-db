import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { startActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

it('prepares, approves, rejects, cancels, reconciles and compensates actions behind the approval gate', async () => {
  const stack = await startActionArtifactStack({
    project: 'actions-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const tenantA = stack.ids.tenantA!;
    // Host configuration of the action capability catalogue (coordinator only).
    const configure = (name: string, requiresApproval: boolean, riskClass: string) =>
      stack.coordinatorQuery(
        'SELECT core.cmd_configure_provider_operation($1, $2, true, true, $3, $4)',
        ['acme', name, requiresApproval, riskClass],
      );
    await configure('send', true, 'high');
    await configure('send', true, 'high');
    await configure('notify', false, 'low');
    await configure('compensate', false, 'medium');
    await expect(configure('send', false, 'high')).rejects.toThrow(/idempotency_conflict/);
    const configured = await stack.ownerQuery(
      `SELECT count(*)::int AS ops FROM core.provider_operations WHERE provider='acme'`,
    );
    expect(configured.rows[0]).toEqual({ ops: 3 });
    // Host configuration is not an API operation, and the coordinator prepares no action.
    const privileges = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api',
        'core.cmd_configure_provider_operation(text,text,boolean,boolean,boolean,text)','EXECUTE') AS api,
        has_function_privilege('agentdb_coordinator',
        'core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb)','EXECUTE') AS coordinator,
        has_table_privilege('agentdb_api', 'core.provider_operations', 'SELECT') AS catalogue`,
    );
    expect(privileges.rows[0]).toEqual({ api: false, coordinator: false, catalogue: false });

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

    const review = await prepare('send');
    const memberResolution = await stack.post(
      actionPath(review.body, 'request-reconciliation'),
      { expectedVersion: 1 },
      stack.ada(randomUUID()),
    );
    expect(memberResolution.status).toBe(403);
    const resolved = await stack.post(
      actionPath(review.body, 'request-reconciliation'),
      { expectedVersion: 1 },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body).toMatchObject({ lifecycle: 'reconciliation_required', version: 2 });
    const compensation = await stack.post(
      actionPath(review.body, 'compensate'),
      { expectedVersion: 2, inputSha256: sha256('undo') },
      stack.ada(randomUUID()),
    );
    expect(compensation.status, JSON.stringify(compensation.body)).toBe(201);
    expect(compensation.body).toMatchObject({
      lifecycle: 'prepared',
      operation: 'compensate',
      idempotencyKey: 'compensate:' + String(review.body['actionId']),
      compensatesActionId: review.body['actionId'],
      inputSha256: sha256('undo'),
    });
    const events = await stack.ownerQuery(
      `SELECT event_type, count(*)::int AS n FROM core.events WHERE tenant_id=$1
        AND event_type LIKE 'action.%' GROUP BY event_type ORDER BY 1`,
      [tenantA],
    );
    expect(Object.fromEntries(events.rows.map((r) => [r.event_type, r.n]))).toEqual({
      'action.approved': 1,
      'action.cancelled': 1,
      'action.compensated': 1,
      'action.prepared': 5,
      'action.reconciliation_required': 1,
      'action.rejected': 1,
    });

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

    // Approval gate: an action held by the governance primary gate require_review is
    // released only when core.governance_may_release_action (020000) allows the approver.
    // Until 020000 defines it, this test installs a stand-in that refuses everyone.
    const stub = await stack.ownerQuery(
      `SELECT to_regprocedure('core.governance_may_release_action(uuid,uuid)') IS NULL AS missing`,
    );
    const ownStub = stub.rows[0].missing === true;
    const setRelease = (body: string) =>
      stack.ownerQuery(
        `CREATE OR REPLACE FUNCTION core.governance_may_release_action(p_action_id uuid,
           p_principal uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog
         AS $fn$ ${body} $fn$`,
      );
    if (ownStub) await setRelease('SELECT false');
    const insertHeld = async (actor: string) => {
      const id = randomUUID();
      await stack.ownerQuery(
        `INSERT INTO core.actions (tenant_id, action_id, action_type, idempotency_key, intent,
           intent_sha256, lifecycle, policy_decision)
         VALUES ($1::uuid, $2::uuid, 'provider.approve', $3,
           jsonb_build_object('provider', 'acme', 'credentialAccount', 'ledger', 'operation', 'send',
             'actorPrincipalId', $4::text, 'inputSha256', $5::text),
           sha256(convert_to($3, 'UTF8')), 'review_required',
           '{"gate":"require_review","requiresApproval":true}'::jsonb)`,
        [tenantA, id, 'held-' + id, actor, sha256('held-' + id)],
      );
      return id;
    };
    const lifecycleOf = (id: string) =>
      stack
        .ownerQuery(
          'SELECT lifecycle, version::int AS version FROM core.actions WHERE action_id = $1::uuid',
          [id],
        )
        .then((r) => r.rows);
    const held = await insertHeld(stack.ids.cam!);
    const heldApproval = await stack.post(
      `/v1/actions/${held}/approve`,
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(heldApproval.status, JSON.stringify(heldApproval.body)).toBe(400);
    expect(heldApproval.body['code'], JSON.stringify(heldApproval.body)).toBe('policy_denied');
    expect(await lifecycleOf(held)).toEqual([{ lifecycle: 'review_required', version: 1 }]);
    // A held action may still be rejected; the gate guards release only.
    const heldReject = await insertHeld(stack.ids.cam!);
    const rejectedHeld = await stack.post(
      `/v1/actions/${heldReject}/reject`,
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(rejectedHeld.status, JSON.stringify(rejectedHeld.body)).toBe(200);
    if (ownStub) {
      // The governance function names the approver an eligible reviewer: release succeeds.
      await setRelease(`SELECT p_principal = '${stack.ids.approver}'::uuid`);
      const released = await stack.post(
        `/v1/actions/${held}/approve`,
        { expectedVersion: 1 },
        stack.approver(randomUUID()),
      );
      expect(released.status, JSON.stringify(released.body)).toBe(200);
      expect(released.body).toMatchObject({ lifecycle: 'approved', version: 2 });
      // Self-approval stays refused even when governance would release to that principal.
      const selfHeld = await insertHeld(stack.ids.approver!);
      const selfRelease = await stack.post(
        `/v1/actions/${selfHeld}/approve`,
        { expectedVersion: 1 },
        stack.approver(randomUUID()),
      );
      expect(selfRelease.status, JSON.stringify(selfRelease.body)).toBe(403);
      expect(selfRelease.body['code']).toBe('permission_denied');
      expect(await lifecycleOf(selfHeld)).toEqual([{ lifecycle: 'review_required', version: 1 }]);
      await stack.ownerQuery('DROP FUNCTION core.governance_may_release_action(uuid, uuid)');
    }
  } finally {
    await stack.stop();
  }
}, 180000);
