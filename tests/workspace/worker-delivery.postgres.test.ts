import { createServer } from 'node:http';
import { once } from 'node:events';
import pg from 'pg';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { storeOutput, grant, format } from './runtime-journal-artifacts.helpers.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

it('binds one continuation across restart and fences module authority across tenants', async () => {
  const stack = await startQueryWaitStack({
    project: 'delivery-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, tenantB, installationA: installationId, agent } = stack.ids;
    const bundlePath = fileURLToPath(new URL('./fixtures/reference-module-v2/', import.meta.url));
    const manifest = parseModuleManifest(
      JSON.parse(readFileSync(bundlePath + 'manifest.json', 'utf8')),
    );
    const digest = manifestDigest(manifest);
    const { moduleKey } = manifest;
    const workerExports = manifest.exports.filter((e) => e.callerKinds.includes('fenced_worker'));
    const requirements = [
      {
        module_key: moduleKey,
        version: manifest.version,
        artifact_sha256: digest,
        exports: workerExports.map((e) => ({
          kind: e.kind,
          key: e.key,
          export_version: e.version,
          contract_id: e.contractId,
        })),
      },
    ];
    const admin = await stack.ownerQuery(
      "SELECT principal_id FROM core.principals WHERE kind='platform_admin' AND status='active'",
    );
    await applyModule(
      { ...stack.apiConnection, user: 'agentdb_migrator' },
      {
        tenantId: tenantA!,
        installationId: installationId!,
        bundlePath,
        approvedArtifactSha256: digest,
        requirements,
      },
      [{ moduleKey, artifactSha256: digest }],
      { principalId: admin.rows[0].principal_id },
    );
    const admit = async () => {
      const result = await stack.post(
        '/v1/queries',
        { installationId, input: { text: 'continuation' } },
        stack.ada(randomUUID()),
      );
      expect(result.status, JSON.stringify(result.body)).toBe(202);
      return String(result.body['itemId']);
    };
    const claim = (key: string) =>
      stack.post('/v1/worker/claims', { poolId: stack.ids.pool }, stack.worker('worker-1', key));
    const start = async (dispatch: string) => {
      const key = randomUUID();
      const result = await stack.withOnlyFixtureDispatch(dispatch, () => claim(key));
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      const work = parseClaimResource(result.body);
      expect(work.effectiveCapabilities).toEqual(
        ['reference_agent.read', 'reference_agent.write'].map((name) => ({
          name,
          scope: { moduleKey },
        })),
      );
      const { generation, attemptId, token } = work;
      const post = (path: string, body: object) =>
        stack.post(
          '/v1/worker/' + path,
          { generation, ...body },
          stack.workerAttempt(token, randomUUID()),
        );
      const started = await post('attempts/' + attemptId + '/executions', {});
      expect(started.status).toBe(201);
      const executionId = started.body['executionId'];
      const checkpoint = async (value: string, runtime?: object) => {
        const payload = {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'proof', value },
          completedActions: ['one'],
          pendingWaits: [],
          pendingActions: [],
          ...(runtime ? { runtime } : {}),
        };
        const saved = await post('executions/' + executionId + '/checkpoints', { payload });
        expect(saved.status, JSON.stringify(saved.body)).toBe(201);
        return { checkpointId: saved.body['checkpointId'], payload };
      };
      const park = (checkpointId: unknown) =>
        post('attempts/' + attemptId + '/park', { checkpointId });
      const ex = workerExports.find((e) => e.key === 'requests.put')!;
      const command = () =>
        post('attempts/' + attemptId + '/modules/' + moduleKey + '/commands/' + ex.key, {
          executionId,
          moduleVersion: manifest.version,
          artifactSha256: digest,
          exportVersion: ex.version,
          contractId: ex.contractId,
          workerRequestId: 'one',
          input: { requestId: 'one', description: 'once' },
        });
      return { key, work, checkpoint, park, executionId, command };
    };
    // The lapsed lease is swept: the attempt expires and its queue row is returned to
    // ready or dead-lettered. Returns that row's state.
    const expire = async (attemptId: string) => {
      await stack.expireFixtureAttempt(attemptId);
      const lease = await stack.ownerQuery(
        `SELECT q.state FROM core.work_attempts a
           JOIN core.queue q ON q.tenant_id=a.tenant_id AND q.item_id=a.work_item_id
          WHERE a.tenant_id=$1 AND a.attempt_id=$2 AND a.lifecycle='expired'`,
        [tenantA, attemptId],
      );
      expect(lease.rowCount).toBe(1);
      return String(lease.rows[0].state);
    };
    // A forged latest checkpoint is never resumed: its row is dead-lettered as poison.
    // In particular, do not silently select the valid older checkpoint.
    const rejectedDispatch = await admit();
    const rejected = await start(rejectedDispatch);
    await rejected.checkpoint('valid');
    await rejected.checkpoint('foreign', {
      format,
      original_work_id: rejectedDispatch,
      execution_id: randomUUID(),
      identity: { tenant_id: tenantA, run_id: rejected.work.runId },
      artifacts: [],
    });
    expect(await expire(rejected.work.attemptId)).toBe('dead');
    const refused = await stack.withOnlyFixtureDispatch(rejectedDispatch, () =>
      claim(randomUUID()),
    );
    expect(refused.status).toBe(204);
    const fence = await stack.ownerQuery(
      `SELECT a.lifecycle, q.generation, q.state, q.dead_reason FROM core.work_attempts a
       JOIN core.queue q ON q.tenant_id=a.tenant_id AND q.item_id=a.work_item_id
       WHERE a.tenant_id=$1 AND a.attempt_id=$2`,
      [tenantA, rejected.work.attemptId],
    );
    expect(fence.rows).toEqual([
      {
        lifecycle: 'expired',
        generation: rejected.work.generation,
        state: 'dead',
        dead_reason: 'unverified_checkpoint',
      },
    ]);

    const dispatch = await admit();
    const crashed = await start(dispatch);
    const committed = await crashed.command();
    expect(committed.status).toBe(200);
    await crashed.checkpoint('before');
    const active = { resource: crashed.work, executionId: String(crashed.executionId) };
    const index = await storeOutput(stack, active, '{"revision":2}');
    const evidence = await storeOutput(stack, active, '{"result":"committed"}');
    const unrelated = await storeOutput(stack, active, '{"result":"unrelated"}');
    const saved = await crashed.checkpoint('committed', {
      format,
      execution_id: crashed.executionId,
      original_work_id: dispatch,
      identity: { tenant_id: tenantA, run_id: crashed.work.runId },
      index,
      artifacts: [grant(evidence)],
    });
    await stack.restartApi();
    expect(await expire(crashed.work.attemptId)).toBe('ready');
    const retry = await start(dispatch);
    expect(retry.work.generation).toBe(crashed.work.generation + 1);
    expect(retry.work.attemptId).not.toBe(crashed.work.attemptId);
    expect(retry.work.resume).toMatchObject({
      checkpointId: saved.checkpointId,
      priorExecutionId: crashed.executionId,
    });
    const text = (retry.work.resume!.delivery as { inlineUtf8: string }).inlineUtf8;
    expect(JSON.parse(text)).toEqual(saved.payload);
    expect(createHash('sha256').update(text).digest('hex')).toBe(retry.work.resume!.sha256);
    const readArtifact = (work: typeof retry.work, id: string) =>
      stack.get(
        '/v1/worker/attempts/' + work.attemptId + '/artifacts/' + id,
        stack.workerAttempt(work.token, randomUUID()),
      );
    expect((await readArtifact(retry.work, index.id)).status).toBe(200);
    expect((await readArtifact(retry.work, evidence.id)).status).toBe(200);
    expect((await readArtifact(retry.work, unrelated.id)).status).toBe(404);
    expect(await retry.command()).toEqual(committed);
    // A fenced module command is a stale attempt. The replacement still owns
    // the original receipt and must be able to replay it after the rejection.
    expect(await crashed.command()).toMatchObject({
      status: 409,
      body: { code: 'stale_attempt', retryable: false },
    });
    expect(await retry.command()).toEqual(committed);
    expect((await claim(crashed.key)).status).not.toBe(201);
    const replay = await claim(retry.key);
    expect(replay.status).toBe(201);
    expect(replay.body).toMatchObject({
      attemptId: retry.work.attemptId,
      resume: retry.work.resume,
    });

    // No parent or journal index can grant access on this top-level retry. Both
    // failed-predecessor paths must skip the earlier keys with missing fields.
    const root = await admit();
    const previous = await start(root);
    const prior = { resource: previous.work, executionId: String(previous.executionId) };
    const step = await storeOutput(stack, prior, '{"step":1}');
    const snapshot = await storeOutput(stack, prior, '{"snapshot":1}');
    const stray = await storeOutput(stack, prior, '{"scratch":1}');
    const sparse = await previous.checkpoint('sparse', {
      execution_id: previous.executionId,
      original_work_id: root,
      identity: { tenant_id: tenantA, run_id: previous.work.runId },
      pipelines: {
        main: {
          steps: {
            a: { phase: 'pending' },
            b: { phase: 'completed', result: step },
          },
        },
      },
      loops: { a: {}, b: { snapshot } },
    });
    expect(await expire(previous.work.attemptId)).toBe('ready');
    const replacement = await start(root);
    expect(replacement.work.resume).toMatchObject({ checkpointId: sparse.checkpointId });
    for (const ref of [step, snapshot]) {
      expect(await readArtifact(replacement.work, ref.id)).toMatchObject({
        status: 200,
        body: { artifactId: ref.id },
      });
    }
    expect((await readArtifact(replacement.work, stray.id)).status).toBe(404);

    const first = await start(await admit());
    const receipt = await first.command();
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
    const old = await first.checkpoint('1');
    // An index excludes claim_state_refs' generic scan. Only the completed-step
    // path grants the successor access after a completed step without a result.
    const parent = { resource: first.work, executionId: String(first.executionId) };
    const output = await storeOutput(stack, parent, '{"output":1}');
    const pending = await storeOutput(stack, parent, '{"pending":1}');
    const latest = await first.checkpoint('2', {
      index: await storeOutput(stack, parent, '{"revision":2}'),
      pipelines: {
        main: {
          steps: {
            a: { phase: 'completed' },
            b: { phase: 'completed', result: output },
            c: { phase: 'pending', result: pending },
          },
        },
      },
    });
    expect((await first.park(old.checkpointId)).status).toBe(409);
    // Fail the continuation insert of the park. The same live lease must still be able
    // to park, with no orphan successor row from the aborted transaction.
    const rows = async () =>
      (
        await stack.ownerQuery(
          'SELECT item_id, state FROM core.queue WHERE tenant_id=$1 ORDER BY item_id',
          [tenantA],
        )
      ).rows;
    const before = await rows();
    await stack.ownerQuery(
      'ALTER TABLE core.queue ADD CONSTRAINT fixture_reject_bind CHECK(parent_item_id IS NULL) NOT VALID',
    );
    expect((await first.park(latest.checkpointId)).status).toBe(500);
    expect(await rows()).toEqual(before);
    await stack.ownerQuery('ALTER TABLE core.queue DROP CONSTRAINT fixture_reject_bind');
    const parked = await first.park(latest.checkpointId);
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body).toMatchObject({
      waiting: false,
      priorExecutionId: first.executionId,
      checkpointId: latest.checkpointId,
    });
    await stack.restartApi();
    expect((await first.park(latest.checkpointId)).status).toBe(401);
    const children = await stack.ownerQuery(
      "SELECT item_id AS work_item_id FROM core.queue WHERE tenant_id=$1 AND parent_item_id=$2 AND state='ready'",
      [tenantA, first.work.workItemId],
    );
    expect(children.rows).toEqual([{ work_item_id: parked.body['successorDispatchId'] }]);
    const next = await start(children.rows[0].work_item_id);
    expect(next.work.attemptId).not.toBe(first.work.attemptId);
    expect(next.work.resume).toMatchObject({
      checkpointId: latest.checkpointId,
      priorExecutionId: first.executionId,
    });
    const bytes = (next.work.resume!.delivery as { inlineUtf8: string }).inlineUtf8;
    expect(JSON.parse(bytes)).toEqual(latest.payload);
    expect(next.work.resume!.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(await readArtifact(next.work, output.id)).toMatchObject({
      status: 200,
      body: { artifactId: output.id },
    });
    expect((await readArtifact(next.work, pending.id)).status).toBe(404);
    expect(await next.command()).toEqual(receipt);
    for (const kind of ['human_decision', 'signal']) {
      const held = await start(await admit());
      const cp = await held.checkpoint(kind);
      await stack.ownerQuery(
        'INSERT INTO core.waits(tenant_id,run_id,work_item_id,attempt_id,wait_kind) VALUES($1,$2,$3,$4,$5)',
        [tenantA, held.work.runId, held.work.workItemId, held.work.attemptId, kind],
      );
      expect((await held.park(cp.checkpointId)).body).toMatchObject({ waiting: true });
      expect(
        (
          await stack.ownerQuery('SELECT 1 FROM core.queue WHERE parent_item_id=$1', [
            held.work.workItemId,
          ])
        ).rows,
      ).toHaveLength(0);
    }
    const revoked = await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability='reference_agent.write' AND scope=$3",
      [tenantA, agent, { moduleKey }],
    );
    expect(revoked.rowCount).toBe(1);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope) VALUES($1,$3,'reference_agent.write','{}'),($2,$3,'reference_agent.write',$4)",
      [tenantA, tenantB, agent, { moduleKey }],
    );
    expect((await next.command()).status).toBe(404);
    const ready = await stack.get(
      '/v1/worker/module-readiness?installationId=' + installationId,
      stack.worker('worker-1', randomUUID()),
    );
    expect(ready.body).toMatchObject({
      ready: false,
      failures: [{ moduleKey, code: 'missing_grant' }],
    });
    expect((await claim(next.key)).status).toBe(403);
    const denied = await admit();
    expect((await stack.withOnlyFixtureDispatch(denied, () => claim(randomUUID()))).status).toBe(
      403,
    );
    expect(
      (await stack.ownerQuery('SELECT attempt_count FROM core.queue WHERE item_id=$1', [denied]))
        .rows,
    ).toEqual([{ attempt_count: 0 }]);
  } finally {
    await stack.stop();
  }
}, 120000);

it('replays only the exact completion after a lost HTTP response and worker takeover', async () => {
  const stack = await startQueryWaitStack({
    project: 'complete-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  const pool = new pg.Pool(stack.apiConnection);
  try {
    const { tenantA, tenantB, installationA, worker2 } = stack.ids;
    const admitted = await stack.post(
      '/v1/queries',
      { installationId: installationA, input: { text: 'replay' } },
      stack.ada(randomUUID()),
    );
    expect(admitted.status).toBe(202);
    const claim = async (subject: string) => {
      const result = await stack.post(
        '/v1/worker/claims',
        { poolId: stack.ids.pool },
        stack.worker(subject, randomUUID()),
      );
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      return parseClaimResource(result.body);
    };
    const prior = await claim('worker-1');
    await stack.ownerQuery(
      "UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1 AND attempt_id=$2",
      [tenantA, prior.attemptId],
    );
    await stack.expireFixtureAttempt(prior.attemptId);
    const work = await claim('worker-2');
    expect(work.workItemId).toBe(prior.workItemId);
    expect(work.generation).toBe(prior.generation + 1);
    const path = '/v1/worker/attempts/' + work.attemptId;
    const key = randomUUID();
    const headers = stack.workerAttempt(work.token, key, 'worker-2');
    const body = { generation: work.generation, resultSha256: 'c'.repeat(64) };
    const complete = path + '/complete';
    const stale = () =>
      stack.post(
        '/v1/worker/attempts/' + prior.attemptId + '/complete',
        { ...body, generation: prior.generation },
        stack.workerAttempt(prior.token, key),
      );
    expect((await stale()).status).toBe(401);

    // Drop the downstream connection only after the actual API response arrives.
    let original: Awaited<ReturnType<typeof stack.post>> | undefined;
    const proxy = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      original = await stack.post(complete, JSON.parse(Buffer.concat(chunks).toString()), headers);
      res.destroy();
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    try {
      const address = proxy.address();
      if (!address || typeof address === 'string') throw new Error('proxy address');
      await expect(
        fetch('http://127.0.0.1:' + address.port + complete, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      ).rejects.toThrow();
    } finally {
      proxy.close();
    }
    expect(original).toEqual({
      status: 200,
      body: {
        attemptId: work.attemptId,
        generation: work.generation,
        runId: work.runId,
        lifecycle: 'completed',
      },
    });

    const snapshot = async () =>
      (
        await stack.ownerQuery(
          `
      SELECT a.worker_id,a.lifecycle,q.state,q.attempt_count,
        a.xmin::text AS attempt_version,q.xmin::text AS work_version,
        r.version,r.output,receipt.xmin::text AS receipt_version,
        (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=a.tenant_id
          AND e.event_type='attempt.completed' AND e.payload->>'attemptId'=a.attempt_id::text) AS effects
      FROM core.work_attempts a JOIN core.queue q ON q.tenant_id=a.tenant_id
        AND q.item_id=a.work_item_id AND q.run_id=a.run_id AND q.generation=a.generation
      JOIN core.runs r ON r.tenant_id=a.tenant_id AND r.run_id=a.run_id
      JOIN core.idempotency_records receipt ON receipt.tenant_id=a.tenant_id
        AND receipt.resource_id=a.attempt_id AND receipt.operation='attempt.completed'
      WHERE a.tenant_id=$1 AND a.attempt_id=$2`,
          [tenantA, work.attemptId],
        )
      ).rows;
    const before = await snapshot();
    expect(before).toMatchObject([
      {
        lifecycle: 'completed',
        state: 'done',
        attempt_count: 2,
        effects: 1,
        output: { sha256: body.resultSha256 },
      },
    ]);
    await stack.restartApi();
    expect(await stack.post(complete, body, headers)).toEqual(original);
    expect(await stack.post(complete, body, headers)).toEqual(original);
    expect((await stale()).status).toBe(401);
    for (const denied of [
      stack.workerAttempt(work.token, key, 'worker-1'),
      stack.workerAttempt(prior.token, key, 'worker-2'),
      stack.workerAttempt(work.token, randomUUID(), 'worker-2'),
      stack.worker('worker-2', key),
    ])
      expect((await stack.post(complete, body, denied)).status).toBe(401);
    for (const changed of [
      { ...body, generation: prior.generation },
      { ...body, resultSha256: 'd'.repeat(64) },
    ]) {
      expect((await stack.post(complete, changed, headers)).status).toBe(401);
    }
    expect((await stack.post(complete, { ...body, extra: true }, headers)).status).toBe(400);
    expect(
      (await stack.post(path + '/heartbeat', { generation: work.generation }, headers)).status,
    ).toBe(401);
    // The tenant is derived by worker authentication, never supplied in the body.
    // Exercise the read boundary with the same principal, worker and attempt in B.
    const read = createApiRequestUnitOfWork(pool).readCompletionReceipt!;
    const identity = {
      scope: 'worker' as const,
      principalId: worker2!,
      workerId: before[0].worker_id,
      workerPoolId: stack.ids.pool!,
      attemptToken: work.token,
      attemptId: work.attemptId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    expect(await read({ ...identity, tenantId: tenantA! }, work.attemptId, body, key)).toEqual(
      original?.body,
    );
    expect(
      await read({ ...identity, tenantId: tenantB! }, work.attemptId, body, key),
    ).toBeUndefined();
    expect(await snapshot()).toEqual(before);
    await stack.ownerQuery(
      'UPDATE core.pool_workers SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND worker_id=$2',
      [tenantA, identity.workerId],
    );
    expect((await stack.post(complete, body, headers)).status).toBe(401);
    expect(
      await read({ ...identity, tenantId: tenantA! }, work.attemptId, body, key),
    ).toBeUndefined();
    expect(await snapshot()).toEqual(before);
  } finally {
    await pool.end();
    await stack.stop();
  }
}, 120000);
