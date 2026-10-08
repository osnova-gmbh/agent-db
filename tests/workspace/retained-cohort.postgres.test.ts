import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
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

  it('fails closed for retained claims and refuses retirement while unfinished processing remains', async () => {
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
    expect(claim.status, JSON.stringify(claim.body)).toBe(404);
    expect(claim.body['code']).toBe('route_not_found');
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
    await expect(
      stack.ownerQuery(`SELECT core.require_claim_cohort($1::uuid,$2::uuid,$3::uuid)`, [
        stack.ids.tenantA,
        item['workItemId'],
        stack.ids.worker1,
      ]),
    ).rejects.toMatchObject({ message: 'permission_denied', detail: 'worker cohort' });
    const attempts = await stack.ownerQuery(
      `SELECT 1 FROM core.work_attempts WHERE work_item_id=$1::uuid`,
      [item['workItemId']],
    );
    expect(attempts.rows).toHaveLength(0);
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
    const retired = await stack.ownerQuery(
      `SELECT core.retire_agent_cohort($1::uuid,$2::uuid,$3::uuid) AS result`,
      [stack.ids.tenantA, stack.ids.installationA, cohort['deployment_id']],
    );
    expect(retired.rows[0]['result']).toMatchObject({ status: 'disabled' });
  });
});
