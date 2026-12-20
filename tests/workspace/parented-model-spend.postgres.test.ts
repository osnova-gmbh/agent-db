import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { startWorkLineageStack } from './work-lineage-settlement-kind.helpers.ts';

it('binds the admitted task and exact spend ledger to a live worker across redelivery', async () => {
  const stack = await startWorkLineageStack({
    project: `spend-${randomUUID()}`,
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const installationId = stack.ids.installationA;
    const priceVersion = `r15-${randomUUID()}`;
    await stack.ownerQuery(
      `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
       VALUES($1,'USD',$2,decode(repeat('00',32),'hex'),'fixture')`,
      [
        priceVersion,
        { 'openai:fixture': { inputPerMillion: '0.0000001', outputPerMillion: '1000' } },
      ],
    );
    const values = { currency: 'USD', maxRunCost: '1000', priceVersion };
    const policy = {
      installationId,
      settingsKey: 'model-spend',
      schemaKey: 'model.spend.v1',
      expectedVersion: 0,
      values,
    };
    const settings = '/v1/agent-settings';
    expect((await stack.post(settings, policy, stack.ada(randomUUID()))).status).toBe(403);
    const admin = stack.mailboxAdmin(randomUUID());
    const saved = await stack.post(settings, policy, admin);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body['contentSha256']).toBe(
      createHash('sha256').update(JSON.stringify(values)).digest('hex'),
    );
    expect((await stack.post(settings, policy, admin)).body).toEqual(saved.body);
    expect((await stack.post(settings, policy, stack.mailboxAdmin(randomUUID()))).status).toBe(409);

    const title = { title: 'R15' };
    const author = stack.ada(randomUUID());
    const opened = await stack.post('/v1/cases', title, author);
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    expect((await stack.post('/v1/cases', title, author)).body).toEqual(opened.body);
    const caseId = opened.body['caseId'];
    const path = `/v1/cases/${caseId}/tasks`;
    for (const other of [stack.cam, stack.bev]) {
      expect((await stack.post(path, title, other(randomUUID()))).status).toBe(404);
    }
    const task = await stack.post(path, title, stack.ada(randomUUID()));
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const taskId = task.body['taskId'];
    const query = { installationId, caseId, taskId, input: { text: 'R15' } };
    const admit = (body: object) => stack.post('/v1/queries', body, stack.ada(randomUUID()));
    expect((await admit({ ...query, taskId: randomUUID() })).status).toBe(404);
    expect(
      (await admit({ ...query, modelSpend: { currency: 'USD', maxCost: '1001' } })).status,
    ).toBe(400);
    const runs = () =>
      stack.ownerQuery('SELECT run_id FROM core.runs WHERE installation_id=$1', [installationId]);
    expect((await runs()).rows).toHaveLength(0);
    const accepted = await admit({
      ...query,
      modelSpend: { currency: 'USD', maxCost: '0.002000000001' },
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
    expect(accepted.body['parentShape']).toBe('run_plus_task');
    const runId = accepted.body['runId'];
    expect((await runs()).rows).toEqual([{ run_id: runId }]);
    const revised = await stack.post(
      settings,
      {
        ...policy,
        expectedVersion: 1,
        values: { ...values, maxRunCost: '0' },
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(revised.status).toBe(200);
    const dispatch = String(accepted.body['dispatchId']);
    await stack.admitFixtureDispatch(dispatch);
    const claimNext = async () => {
      const response = await stack.post(
        '/v1/worker/claims',
        { poolId: stack.ids.pool },
        stack.worker('worker-1', randomUUID()),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return parseClaimResource(response.body);
    };
    const claim = await claimNext();
    expect(claim.parents).toEqual({ parentShape: 'run_plus_task', runId, caseId, taskId });
    expect(claim.modelSpend).toMatchObject({
      cap: '0.002000000001',
      settingsVersionId: saved.body['settingsVersionId'],
      settingsSha256: saved.body['contentSha256'],
    });
    const worker = () => stack.workerAttempt(claim.token, randomUUID());
    const generation = claim.generation;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation },
      worker(),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const reservations = `/v1/worker/executions/${started.body['executionId']}/model-spend/reservations`;
    const intent = {
      generation,
      callId: randomUUID(),
      requestId: randomUUID(),
      requestSha256: 'a'.repeat(64),
      modelKey: 'openai:fixture',
      priceVersion,
      currency: 'USD',
      maxInputTokens: 1,
      maxOutputTokens: 2,
    };
    const reserve = (body: object) => stack.post(reservations, body, worker());
    const held = await reserve(intent);
    expect(held.status, JSON.stringify(held.body)).toBe(201);
    expect(held.body).toMatchObject({
      reservedCost: '0.002000000001',
      balance: { available: '0.000000000000' },
    });
    expect((await reserve(intent)).body).toEqual(held.body);
    expect((await reserve({ ...intent, maxOutputTokens: 1 })).status).toBe(409);
    expect((await reserve({ ...intent, generation: generation + 1 })).status).toBe(409);
    const denied = await reserve({ ...intent, callId: randomUUID(), requestId: randomUUID() });
    expect(denied.body).toMatchObject({ code: 'policy_denied' });
    const settle = (actualOutputTokens: number) =>
      stack.post(
        `${reservations}/${intent.callId}/settle`,
        {
          generation,
          actualInputTokens: 1,
          actualOutputTokens,
          evidenceSha256: 'b'.repeat(64),
        },
        worker(),
      );
    expect((await settle(3)).status).toBe(400);
    const settled = await settle(1);
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body).toMatchObject({
      actualCost: '0.001000000001',
      balance: { available: '0.001000000000', outstanding: '0.000000000000' },
    });
    expect((await settle(1)).body).toEqual(settled.body);
    expect((await settle(0)).status).toBe(409);
    // The broker timeout and the database lease are independent fences.
    await stack.ownerQuery(
      "UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1 AND attempt_id=$2",
      [stack.ids.tenantA, claim.attemptId],
    );
    await stack.expireFixtureAttempt(claim.attemptId);
    const replacement = await claimNext();
    expect(replacement.parents).toEqual(claim.parents);
    expect(replacement.modelSpend).toMatchObject({
      spent: '0.001000000001',
      available: '0.001000000000',
    });
    expect([401, 409]).toContain((await reserve(intent)).status);
    const ledger = await stack.ownerQuery(
      `SELECT count(*)::int AS intents,count(r.call_id)::int AS resolutions
       FROM core.model_call_intents i LEFT JOIN core.model_call_resolutions r USING(tenant_id,run_id,call_id)
       WHERE i.tenant_id=$1 AND i.run_id=$2`,
      [stack.ids.tenantA, runId],
    );
    expect(ledger.rows).toEqual([{ intents: 1, resolutions: 1 }]);
  } finally {
    await stack.stop();
  }
}, 180_000);
