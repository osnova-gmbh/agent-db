import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

describe('retained cohort eligibility (D09 postgres)', () => {
  let stack: GovernanceStack;

  beforeAll(async () => {
    stack = await startGovernanceStack('retained_cohort', 18875);
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function route() {
    const rows = await stack.ownerQuery(
      `SELECT d.deployment_id, d.pool_id, d.definition_id, d.version_id,
              i.installation_id
         FROM core.agent_deployments d
         JOIN core.agent_installations i USING (tenant_id, installation_id)
        WHERE i.tenant_id=$1::uuid AND i.installation_id=$2::uuid`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    return rows.rows[0]!;
  }

  it('serializes run admission with an installation transition', async () => {
    const cohort = await route();
    const workspace = await stack.ownerQuery(
      `SELECT workspace_id FROM core.workspaces WHERE tenant_id=$1::uuid AND is_default`,
      [stack.ids.tenantA],
    );
    const blocker = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await blocker.connect();
    const runId = randomUUID();
    try {
      await stack.ownerQuery(
        `INSERT INTO core.objects (tenant_id,object_id,type_key,type_version,workspace_id)
         VALUES ($1::uuid,$2::uuid,'run',1,$3::uuid)`,
        [stack.ids.tenantA, runId, workspace.rows[0]['workspace_id']],
      );
      await blocker.query('BEGIN');
      await blocker.query('SET LOCAL ROLE agentdb_owner');
      const held = await blocker.query(
        `SELECT 1 FROM core.agent_installations
          WHERE tenant_id=$1::uuid AND installation_id=$2::uuid FOR UPDATE`,
        [stack.ids.tenantA, stack.ids.installationA],
      );
      expect(held.rowCount).toBe(1);
      const insertion = stack.ownerQuery(
        `INSERT INTO core.runs (tenant_id,run_id,workspace_id,installation_id,
           definition_id,version_id,deployment_id,pool_id,lifecycle)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7::uuid,$8::uuid,'queued')`,
        [
          stack.ids.tenantA,
          runId,
          workspace.rows[0]['workspace_id'],
          stack.ids.installationA,
          cohort['definition_id'],
          cohort['version_id'],
          cohort['deployment_id'],
          cohort['pool_id'],
        ],
      );
      const pending = await Promise.race([
        insertion.then(
          () => 'finished',
          () => 'failed',
        ),
        new Promise<string>((resolve) => setTimeout(() => resolve('waiting'), 150)),
      ]);
      expect(pending).toBe('waiting');
      await blocker.query(
        `UPDATE core.agent_deployments SET status='retained'
          WHERE tenant_id=$1::uuid AND deployment_id=$2::uuid`,
        [stack.ids.tenantA, cohort['deployment_id']],
      );
      await blocker.query(
        `UPDATE core.agent_installations SET status='retained'
          WHERE tenant_id=$1::uuid AND installation_id=$2::uuid`,
        [stack.ids.tenantA, stack.ids.installationA],
      );
      await blocker.query('COMMIT');
      await expect(insertion).rejects.toMatchObject({
        message: 'route_not_found',
        detail: 'active admission cohort',
      });
      const absent = await stack.ownerQuery(`SELECT 1 FROM core.runs WHERE run_id=$1::uuid`, [
        runId,
      ]);
      expect(absent.rows).toHaveLength(0);
    } finally {
      await blocker.query('ROLLBACK').catch(() => undefined);
      await blocker.end();
    }
    await stack.stop();
    stack = await startGovernanceStack('retained_main', 18876);
  });

  it('keeps unfinished runless task work on its active cohort', async () => {
    const cohort = await route();
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Runless retention guard' },
      stack.ada('runless-case-' + randomUUID()),
    );
    expect(opened.status).toBe(201);
    const task = await stack.post(
      `/v1/cases/${opened.body['caseId']}/tasks`,
      { title: 'Runless task' },
      stack.ada('runless-task-' + randomUUID()),
    );
    expect(task.status).toBe(201);
    const workId = randomUUID();
    const dispatchId = randomUUID();
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
        $1::uuid,$2::uuid,$3::uuid,'task',NULL,$4::uuid,$5::uuid,$6::uuid,1,
        $2::uuid,NULL,NULL,NULL,NULL,'{}'::jsonb,NULL)`,
      [
        stack.ids.tenantA,
        workId,
        dispatchId,
        opened.body['caseId'],
        task.body['taskId'],
        cohort['pool_id'],
      ],
    );
    await expect(
      stack.ownerQuery('SELECT core.retain_agent_cohort($1::uuid,$2::uuid,$3::uuid)', [
        stack.ids.tenantA,
        stack.ids.installationA,
        cohort['deployment_id'],
      ]),
    ).rejects.toMatchObject({ message: 'invalid_transition', detail: 'runless work remains' });
    const status = await stack.ownerQuery(
      `SELECT i.status AS installation,d.status AS deployment
         FROM core.agent_installations i
         JOIN core.agent_deployments d USING(tenant_id,installation_id)
        WHERE i.tenant_id=$1::uuid AND i.installation_id=$2::uuid`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    expect(status.rows).toEqual([{ installation: 'active', deployment: 'active' }]);
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid",
      [stack.ids.tenantA, workId],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND dispatch_id=$2::uuid",
      [stack.ids.tenantA, dispatchId],
    );
    const retained = await stack.ownerQuery(
      'SELECT core.retain_agent_cohort($1::uuid,$2::uuid,$3::uuid) AS result',
      [stack.ids.tenantA, stack.ids.installationA, cohort['deployment_id']],
    );
    expect(retained.rows[0]['result']).toMatchObject({ status: 'retained' });
    await stack.stop();
    stack = await startGovernanceStack('retained_after_runless', 18878);
  });

  it('keeps pure runless task successors on the active pool route', async () => {
    const cohort = await route();
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Runless successor cohort' },
      stack.ada('runless-successor-case-' + randomUUID()),
    );
    expect(opened.status).toBe(201);
    const task = await stack.post(
      `/v1/cases/${opened.body['caseId']}/tasks`,
      { title: 'Runless successor task' },
      stack.ada('runless-successor-task-' + randomUUID()),
    );
    expect(task.status).toBe(201);
    const rootId = randomUUID();
    const rootDispatchId = randomUUID();
    const successorId = randomUUID();
    const successorDispatchId = randomUUID();
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
        $1::uuid,$2::uuid,$3::uuid,'task',NULL,$4::uuid,$5::uuid,$6::uuid,1,
        $2::uuid,NULL,NULL,NULL,NULL,'{}'::jsonb,NULL)`,
      [
        stack.ids.tenantA,
        rootId,
        rootDispatchId,
        opened.body['caseId'],
        task.body['taskId'],
        cohort['pool_id'],
      ],
    );
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='continued' WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid",
      [stack.ids.tenantA, rootId],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND dispatch_id=$2::uuid",
      [stack.ids.tenantA, rootDispatchId],
    );
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
        $1::uuid,$2::uuid,$3::uuid,'task',NULL,$4::uuid,$5::uuid,$6::uuid,2,
        $7::uuid,$7::uuid,$8::uuid,NULL,NULL,'{}'::jsonb,'settled')`,
      [
        stack.ids.tenantA,
        successorId,
        successorDispatchId,
        opened.body['caseId'],
        task.body['taskId'],
        cohort['pool_id'],
        rootId,
        rootDispatchId,
      ],
    );
    await stack.ownerQuery('SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)', [
      stack.ids.tenantA,
      successorId,
      stack.ids.worker1,
    ]);
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid",
      [stack.ids.tenantA, successorId],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND dispatch_id=$2::uuid",
      [stack.ids.tenantA, successorDispatchId],
    );
  });

  it('routes new v2 work while v1 retry and paused work remain claimable', async () => {
    const v1 = await route();
    const fixture = processingFixture(stack);
    const retryAdmitted = await fixture.admit('retained-retry-' + randomUUID());
    const pausedAdmitted = await fixture.admit('retained-paused-' + randomUUID());
    await fixture.outcome(retryAdmitted.item, 'retry', 'retained-v1-retry');
    const paused = await fixture.outcome(pausedAdmitted.item, 'paused', 'retained-v1-paused');
    const retryState = await stack.get(
      `/v1/processing-items/${retryAdmitted.item['processingId']}`,
      stack.ada('retained-retry-state'),
    );
    expect(retryState.body['state']).toBe('retry');
    expect(paused.item['state']).toBe('paused');

    await stack.ownerQuery(
      `UPDATE core.pool_workers SET status='disabled'
        WHERE pool_id=$1::uuid AND principal_id=$2::uuid`,
      [v1['pool_id'], stack.ids.worker2],
    );
    await stack.ownerQuery(`SELECT core.retain_agent_cohort($1::uuid,$2::uuid,$3::uuid)`, [
      stack.ids.tenantA,
      stack.ids.installationA,
      v1['deployment_id'],
    ]);
    const version = await stack.post(
      `/v1/admin/agent-definitions/${v1['definition_id']}/versions`,
      {
        versionLabel: '2.0.0',
        executableSha256: '11'.repeat(32),
        manifestSha256: '22'.repeat(32),
      },
      platformHeaders('retained-v2-version'),
    );
    expect(version.status, JSON.stringify(version.body)).toBe(201);
    const pool = await stack.post(
      '/v1/admin/pools',
      { definitionId: v1['definition_id'], versionId: version.body['versionId'], name: 'v2' },
      platformHeaders('retained-v2-pool'),
    );
    expect(pool.status, JSON.stringify(pool.body)).toBe(201);
    const worker = await stack.post(
      `/v1/admin/pools/${pool.body['poolId']}/workers`,
      { principalId: stack.ids.worker2 },
      platformHeaders('retained-v2-worker'),
    );
    expect(worker.status, JSON.stringify(worker.body)).toBe(201);
    const installation = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids.tenantA,
        definitionId: v1['definition_id'],
        versionId: version.body['versionId'],
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders('retained-v2-installation'),
    );
    expect(installation.status, JSON.stringify(installation.body)).toBe(201);
    const deployment = await stack.post(
      '/v1/admin/deployments',
      {
        tenantId: stack.ids.tenantA,
        installationId: installation.body['installationId'],
        poolId: pool.body['poolId'],
      },
      platformHeaders('retained-v2-deployment'),
    );
    expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);

    const v1Ready = await stack.get(
      `/v1/worker/module-readiness?installationId=${stack.ids.installationA}`,
      stack.worker('worker-1', 'retained-v1-ready'),
    );
    expect(v1Ready.status, JSON.stringify(v1Ready.body)).toBe(200);
    expect(v1Ready.body).toMatchObject({
      ready: true,
      installationId: stack.ids.installationA,
      agentVersionId: v1['version_id'],
      deploymentId: v1['deployment_id'],
      poolId: v1['pool_id'],
      cohortStatus: 'retained',
    });
    const v2Ready = await stack.get(
      `/v1/worker/module-readiness?installationId=${installation.body['installationId']}`,
      stack.worker('worker-2', 'retained-v2-ready'),
    );
    expect(v2Ready.status, JSON.stringify(v2Ready.body)).toBe(200);
    expect(v2Ready.body).toMatchObject({
      ready: true,
      installationId: installation.body['installationId'],
      agentVersionId: version.body['versionId'],
      poolId: pool.body['poolId'],
      cohortStatus: 'active',
    });
    const spoofedVersion = await stack.get(
      `/v1/worker/module-readiness?installationId=${installation.body['installationId']}&versionId=${v1['version_id']}`,
      stack.worker('worker-2', 'spoofed-version-ready'),
    );
    expect(spoofedVersion.status).toBe(400);
    expect(
      (
        await stack.get(
          `/v1/worker/module-readiness?installationId=${stack.ids.installationA}`,
          stack.worker('worker-2', 'wrong-v1-ready'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.get(
          `/v1/worker/module-readiness?installationId=${installation.body['installationId']}`,
          stack.worker('worker-1', 'wrong-v2-ready'),
        )
      ).status,
    ).toBe(404);
    await expect(
      stack.ownerQuery(`SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        retryAdmitted.item['workItemId'],
        stack.ids.worker2,
      ]),
    ).rejects.toMatchObject({ message: 'permission_denied', detail: 'worker cohort' });

    await fixture.makeDue(retryState.body);
    const retryClaim = await claimDispatch(
      stack,
      String(retryState.body['dispatchId']),
      'v1-retry',
    );
    expect(retryClaim.status, JSON.stringify(retryClaim.body)).toBe(201);
    expect(retryClaim.body['route']).toMatchObject({
      installationId: stack.ids.installationA,
      versionId: v1['version_id'],
      poolId: v1['pool_id'],
    });
    const requeued = await stack.post(
      `/v1/processing-items/${paused.item['processingId']}/requeue`,
      { expectedVersion: paused.item['version'], reasonCode: 'retained_resume' },
      stack.ada('retained-v1-requeue'),
    );
    expect(requeued.status, JSON.stringify(requeued.body)).toBe(202);
    const pausedClaim = await claimDispatch(
      stack,
      String(requeued.body['dispatchId']),
      'v1-paused-resume',
    );
    expect(pausedClaim.status, JSON.stringify(pausedClaim.body)).toBe(201);
    expect(pausedClaim.body['route']).toMatchObject({
      installationId: stack.ids.installationA,
      versionId: v1['version_id'],
    });

    const input = await prepareQueryInput(stack, { text: 'new v2 work' }, 'retained-v2-input');
    const query = await stack.post('/v1/queries', { input }, stack.ada('retained-v2-query'));
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const newWork = await stack.ownerQuery(
      `SELECT r.installation_id,r.version_id,r.pool_id,d.dispatch_id,w.work_item_id
         FROM core.runs r JOIN core.work_items w USING(tenant_id,run_id)
         JOIN core.queue_dispatches d USING(tenant_id,work_item_id)
        WHERE r.tenant_id=$1::uuid AND r.run_id=$2::uuid`,
      [stack.ids.tenantA, query.body['runId']],
    );
    expect(newWork.rows[0]).toMatchObject({
      installation_id: installation.body['installationId'],
      version_id: version.body['versionId'],
      pool_id: pool.body['poolId'],
    });
    const v2Dispatch = String(newWork.rows[0]['dispatch_id']);
    await stack.admitFixtureDispatch(v2Dispatch);
    const v2Claim = await stack.withOnlyFixtureDispatch(v2Dispatch, () =>
      stack.post(
        '/v1/worker/claims',
        { poolId: pool.body['poolId'] },
        stack.worker('worker-2', 'retained-v2-claim'),
      ),
    );
    expect(v2Claim.status, JSON.stringify(v2Claim.body)).toBe(201);
    expect(v2Claim.body['route']).toMatchObject({
      installationId: installation.body['installationId'],
      versionId: version.body['versionId'],
      poolId: pool.body['poolId'],
    });
    await expect(
      stack.ownerQuery(`SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        newWork.rows[0]['work_item_id'],
        stack.ids.worker1,
      ]),
    ).rejects.toMatchObject({ message: 'permission_denied', detail: 'worker cohort' });
    await stack.ownerQuery(
      `UPDATE core.pool_workers SET status='active'
        WHERE pool_id=$1::uuid AND principal_id=$2::uuid`,
      [v1['pool_id'], stack.ids.worker2],
    );
    const ambiguousReady = await stack.get(
      `/v1/worker/module-readiness?installationId=${installation.body['installationId']}`,
      stack.worker('worker-2', 'ambiguous-v2-ready'),
    );
    expect(ambiguousReady.status).toBe(409);
    expect(ambiguousReady.body['code']).toBe('ambiguous_route');
    await expect(
      stack.ownerQuery(`SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        retryAdmitted.item['workItemId'],
        stack.ids.worker2,
      ]),
    ).rejects.toMatchObject({ message: 'ambiguous_route' });
    await stack.ownerQuery(
      `UPDATE core.pool_workers SET status='disabled'
        WHERE pool_id=$1::uuid AND principal_id=$2::uuid`,
      [v1['pool_id'], stack.ids.worker2],
    );
    await expect(
      stack.ownerQuery(`SELECT core.retire_agent_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        stack.ids.installationA,
        v1['deployment_id'],
      ]),
    ).rejects.toMatchObject({ message: 'invalid_transition', detail: 'retained work remains' });
    await stack.stop();
    stack = await startGovernanceStack('retained_retirement', 18877);
  }, 120_000);

  it('claims pinned retained work and refuses retirement while unfinished processing remains', async () => {
    const cohort = await route();
    const status = await stack.ownerQuery(
      `SELECT status FROM core.agent_installations WHERE installation_id=$1::uuid`,
      [stack.ids.installationA],
    );
    expect(status.rows[0]['status']).toBe('active');
    const fixture = processingFixture(stack);
    const { item } = await fixture.admit('retained-' + randomUUID());
    const runId = String(item['runId']);
    await stack.ownerQuery(`SELECT core.require_active_runless_pool($1::uuid,$2::uuid)`, [
      stack.ids.tenantA,
      cohort['pool_id'],
    ]);
    await expect(
      stack.ownerQuery(`UPDATE core.runs SET version_id=$2::uuid WHERE run_id=$1::uuid`, [
        runId,
        randomUUID(),
      ]),
    ).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'run route pin is immutable',
    });
    await stack.ownerQuery(`SELECT core.retain_agent_cohort($1::uuid,$2::uuid,$3::uuid)`, [
      stack.ids.tenantA,
      stack.ids.installationA,
      cohort['deployment_id'],
    ]);
    const claim = await claimDispatch(stack, String(item['dispatchId']), 'retained-claim');
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    expect(claim.body['route']).toMatchObject({
      installationId: stack.ids.installationA,
      deploymentId: cohort['deployment_id'],
      poolId: cohort['pool_id'],
      versionId: cohort['version_id'],
    });
    await expect(
      stack.ownerQuery(`SELECT core.require_active_runless_pool($1::uuid,$2::uuid)`, [
        stack.ids.tenantA,
        cohort['pool_id'],
      ]),
    ).rejects.toMatchObject({
      message: 'route_not_found',
      detail: 'active runless pool cohort',
    });
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Retained task admission' },
      stack.ada('retained-case-' + randomUUID()),
    );
    expect(opened.status).toBe(201);
    const task = await stack.post(
      `/v1/cases/${opened.body['caseId']}/tasks`,
      { title: 'Retained task' },
      stack.ada('retained-task-' + randomUUID()),
    );
    expect(task.status).toBe(201);
    const runlessWorkId = randomUUID();
    await expect(
      stack.ownerQuery(
        `SELECT core.create_work_with_dispatch(
          $1::uuid,$2::uuid,$3::uuid,'task',NULL,$4::uuid,$5::uuid,$6::uuid,1,
          $2::uuid,NULL,NULL,NULL,NULL,'{}'::jsonb,NULL)`,
        [
          stack.ids.tenantA,
          runlessWorkId,
          randomUUID(),
          opened.body['caseId'],
          task.body['taskId'],
          cohort['pool_id'],
        ],
      ),
    ).rejects.toMatchObject({
      message: 'route_not_found',
      detail: 'active runless pool cohort',
    });
    const missingRunless = await stack.ownerQuery(
      `SELECT 1 FROM core.work_items WHERE work_item_id=$1::uuid`,
      [runlessWorkId],
    );
    expect(missingRunless.rows).toHaveLength(0);
    await expect(
      stack.ownerQuery(
        `UPDATE core.agent_installations SET status='active' WHERE installation_id=$1::uuid`,
        [stack.ids.installationA],
      ),
    ).rejects.toMatchObject({ message: 'invalid_transition', detail: 'retained installation' });
    await stack.ownerQuery(`SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)`, [
      stack.ids.tenantA,
      item['workItemId'],
      stack.ids.worker1,
    ]);
    const attempts = await stack.ownerQuery(
      `SELECT 1 FROM core.work_attempts WHERE work_item_id=$1::uuid`,
      [item['workItemId']],
    );
    expect(attempts.rows).toHaveLength(1);
    await expect(
      stack.ownerQuery(`SELECT core.retire_agent_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        stack.ids.installationA,
        cohort['deployment_id'],
      ]),
    ).rejects.toMatchObject({ message: 'invalid_transition', detail: 'retained work remains' });
    await stack.ownerQuery(
      `UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed'
        WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [stack.ids.tenantA, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.runs SET lifecycle='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [stack.ids.tenantA, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.queue_dispatches SET lifecycle='settled' WHERE dispatch_id=$1::uuid`,
      [item['dispatchId']],
    );
    for (const state of ['queued', 'processing', 'retry', 'paused', 'review_required']) {
      await stack.ownerQuery(
        `UPDATE core.processing_items SET state=$2 WHERE processing_id=$1::uuid`,
        [item['processingId'], state],
      );
      await expect(
        stack.ownerQuery(`SELECT core.retire_agent_cohort($1::uuid,$2::uuid,$3::uuid)`, [
          stack.ids.tenantA,
          stack.ids.installationA,
          cohort['deployment_id'],
        ]),
      ).rejects.toMatchObject({ message: 'invalid_transition', detail: 'retained work remains' });
    }
    await stack.ownerQuery(
      `UPDATE core.processing_items SET state='completed' WHERE processing_id=$1::uuid`,
      [item['processingId']],
    );
    const remaining = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.runs r WHERE r.tenant_id=$1::uuid
           AND r.installation_id=$2::uuid
           AND r.lifecycle NOT IN ('succeeded','failed','cancelled')) AS runs,
         (SELECT count(*)::int FROM core.work_items w JOIN core.runs r USING(tenant_id,run_id)
           WHERE r.tenant_id=$1::uuid AND r.installation_id=$2::uuid
             AND w.lifecycle NOT IN ('settled','dead')) AS work,
         (SELECT count(*)::int FROM core.processing_items p JOIN core.runs r USING(tenant_id,run_id)
           WHERE r.tenant_id=$1::uuid AND r.installation_id=$2::uuid
             AND p.state IN ('queued','processing','retry','paused','review_required')) AS processing,
         (SELECT count(*)::int FROM core.work_items w
           WHERE w.tenant_id=$1::uuid AND w.run_id IS NULL AND w.pool_id=$3::uuid
             AND w.lifecycle NOT IN ('settled','dead')) AS runless`,
      [stack.ids.tenantA, stack.ids.installationA, cohort['pool_id']],
    );
    expect(remaining.rows[0]).toMatchObject({ runs: 0, work: 0, processing: 0, runless: 0 });
    const retired = await stack.ownerQuery(
      `SELECT core.retire_agent_cohort($1::uuid,$2::uuid,$3::uuid) AS result`,
      [stack.ids.tenantA, stack.ids.installationA, cohort['deployment_id']],
    );
    expect(retired.rows[0]['result']).toMatchObject({ status: 'disabled' });
  });
});
