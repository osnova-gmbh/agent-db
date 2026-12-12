import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  countAttempts,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { digestHex } from './artifact-finalize-required.helpers.ts';
import { EXEC_SHA, MANIFEST_SHA, platformHeaders } from './publication-stack.helpers.ts';

describe('claim materialization hardening (WS3-T02 postgres)', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-ws3-claim-materialization-hard',
      port: 55495,
      adminPort: 18135,
    });
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('uses only the latest case manifest and propagates classification', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Context case' },
      stack.ada('ws3-hc-case'),
    );
    const caseId = String(opened.body['caseId']);
    const oldManifest = randomUUID();
    const newManifest = randomUUID();
    const oldItem = randomUUID();
    const newItem = randomUUID();
    const oldLine = 'evidence\nold.provenance\nOLD-MARKER';
    const newLine = 'evidence\nnew.provenance\nNEW-MARKER';
    await stack.ownerQuery(
      `INSERT INTO core.context_items (
         tenant_id, item_id, item_version, authority_class, provenance, classification,
         classification_registry_version, content, content_sha256, byte_length
       ) VALUES
         ($1::uuid, $2::uuid, 1, 'evidence', 'old.provenance', 'internal', 1, $3,
          decode($4, 'hex'), $5),
         ($1::uuid, $6::uuid, 1, 'evidence', 'new.provenance', 'confidential', 1, $7,
          decode($8, 'hex'), $9);`,
      [
        stack.ids.tenantA,
        oldItem,
        'OLD-MARKER',
        digestHex(oldLine),
        Buffer.byteLength('OLD-MARKER'),
        newItem,
        'NEW-MARKER',
        digestHex(newLine),
        Buffer.byteLength('NEW-MARKER'),
      ],
    );
    await stack.ownerQuery(
      `INSERT INTO core.context_manifests (
         tenant_id, manifest_id, case_id, max_classification, classification_registry_version,
         budget_bytes, budget_items, budget_tokens, created_at
       ) VALUES
         ($1::uuid, $2::uuid, $3::uuid, 'internal', 1, 65536, 32, 8192,
          clock_timestamp() - interval '2 hours'),
         ($1::uuid, $4::uuid, $3::uuid, 'confidential', 1, 65536, 32, 8192,
          clock_timestamp() - interval '1 hour');`,
      [stack.ids.tenantA, oldManifest, caseId, newManifest],
    );
    await stack.ownerQuery(
      `INSERT INTO core.context_manifest_items (
         tenant_id, manifest_id, position, item_id, item_version, authority_class
       ) VALUES
         ($1::uuid, $2::uuid, 1, $3::uuid, 1, 'evidence'),
         ($1::uuid, $4::uuid, 1, $5::uuid, 1, 'evidence');`,
      [stack.ids.tenantA, oldManifest, oldItem, newManifest, newItem],
    );
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-hc-rpt', 'ctx-input', {
      caseId,
      taskId: String(
        (
          await stack.post(
            `/v1/cases/${caseId}/tasks`,
            { title: 'Ctx task' },
            stack.ada('ws3-hc-task'),
          )
        ).body['taskId'],
      ),
    });
    const { resource } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-hc-claim',
    );
    expect(resource.context.manifest.maxClassification).toBe('confidential');
    expect(resource.context.manifest.items).toHaveLength(1);
    expect(resource.context.snapshot.delivery).toMatchObject({
      inlineUtf8: expect.stringContaining('NEW-MARKER'),
    });
    expect(JSON.stringify(resource.context.snapshot.delivery)).not.toContain('OLD-MARKER');
    expect(resource.context.snapshot.provenance.configurationDigest).not.toBe(
      resource.context.snapshot.sha256,
    );
  });

  it('fails closed on over-cap context rendering without creating an attempt', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Big ctx' },
      stack.ada('ws3-hc-big-case'),
    );
    const caseId = String(opened.body['caseId']);
    const manifestId = randomUUID();
    const itemId = randomUUID();
    const big = 'X'.repeat(65530);
    await stack.ownerQuery(
      `INSERT INTO core.context_items (
         tenant_id, item_id, item_version, authority_class, provenance, classification,
         classification_registry_version, content, content_sha256, byte_length
       ) VALUES ($1::uuid, $2::uuid, 1, 'evidence', 'big', 'internal', 1, $3,
         decode($4, 'hex'), $5);`,
      [stack.ids.tenantA, itemId, big, digestHex(`evidence\nbig\n${big}`), Buffer.byteLength(big)],
    );
    await stack.ownerQuery(
      `INSERT INTO core.context_manifests (
         tenant_id, manifest_id, case_id, max_classification, classification_registry_version,
         budget_bytes, budget_items, budget_tokens
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'internal', 1, 131072, 32, 8192);`,
      [stack.ids.tenantA, manifestId, caseId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.context_manifest_items (
         tenant_id, manifest_id, position, item_id, item_version, authority_class
       ) VALUES ($1::uuid, $2::uuid, 1, $3::uuid, 1, 'evidence');`,
      [stack.ids.tenantA, manifestId, itemId],
    );
    const taskId = String(
      (
        await stack.post(
          `/v1/cases/${caseId}/tasks`,
          { title: 'Big' },
          stack.ada('ws3-hc-big-task'),
        )
      ).body['taskId'],
    );
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-hc-big', 'big-input', {
      caseId,
      taskId,
    });
    expect(query.status).toBe(202);
    const before = await countAttempts(stack.ownerQuery);
    const claim = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-hc-big-claim'),
    );
    expect(claim.status).toBe(400);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
  });

  it('claims an explicit dispatch when the pool has two active deployments', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-hc-multi-dep',
      'multi-dep-input',
    );
    const existing = await stack.ownerQuery(
      `SELECT d.pool_id, d.definition_id, d.version_id,
              i.executable_sha256, i.manifest_sha256
         FROM core.agent_deployments d
         JOIN core.agent_installations i
           ON i.tenant_id = d.tenant_id AND i.installation_id = d.installation_id
        WHERE d.tenant_id = $1::uuid AND d.status = 'active'
        LIMIT 1`,
      [stack.ids.tenantA],
    );
    const row = existing.rows[0]!;
    const tenantBInstallationId = randomUUID();
    const tenantBDeploymentId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version)
       VALUES ($1::uuid, $2::uuid, 'installation', 1)`,
      [stack.ids.tenantB, tenantBInstallationId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.agent_installations (
         tenant_id, installation_id, definition_id, version_id, agent_principal_id,
         status, executable_sha256, manifest_sha256
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'active', $6, $7)`,
      [
        stack.ids.tenantB,
        tenantBInstallationId,
        row['definition_id'],
        row['version_id'],
        stack.ids.agent,
        row['executable_sha256'],
        row['manifest_sha256'],
      ],
    );
    await stack.ownerQuery(
      `INSERT INTO core.agent_deployments (
         tenant_id, deployment_id, installation_id, pool_id, definition_id, version_id, status
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, 'active')`,
      [
        stack.ids.tenantB,
        tenantBDeploymentId,
        tenantBInstallationId,
        row['pool_id'],
        row['definition_id'],
        row['version_id'],
      ],
    );
    const activeCount = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.agent_deployments
        WHERE pool_id = $1::uuid
          AND status = 'active'`,
      [row['pool_id']],
    );
    expect(Number(activeCount.rows[0]?.['n'])).toBeGreaterThanOrEqual(2);
    const dispatchId = String(query.body['dispatchId']);
    await stack.publishPending();
    const countRow = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.queue_dispatches d
         JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
         LEFT JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
         JOIN core.pool_workers pw
           ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
          AND pw.principal_id = $2::uuid AND pw.status = 'active'
        WHERE d.dispatch_id = $1::uuid
          AND d.lifecycle IN ('pending', 'published')
          AND w.lifecycle = 'queued'`,
      [dispatchId, stack.ids.worker1],
    );
    expect(Number(countRow.rows[0]?.['n'])).toBe(1);
    const { resource } = await claimAndParse(stack, dispatchId, 'ws3-hc-multi-dep-claim');
    expect(resource.dispatchId).toBe(dispatchId);
  });

  it('pins task-only route to lineage run deployment despite newer pool deployments', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Route case' },
      stack.ada('ws3-hc-route-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Route task' },
      stack.ada('ws3-hc-route-task'),
    );
    const taskId = String(task.body['taskId']);
    const { query, input } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-hc-route',
      'route-input',
      { caseId, taskId },
    );
    const pinned = await stack.ownerQuery(
      `SELECT r.deployment_id FROM core.runs r WHERE r.run_id = $1::uuid`,
      [query.body['runId']],
    );
    const pinnedDeployment = String(pinned.rows[0]?.['deployment_id']);
    const poolRow = await stack.ownerQuery(
      `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid LIMIT 1`,
      [stack.ids.tenantA],
    );
    const altDef = await stack.post(
      '/v1/admin/agent-definitions',
      {
        publisherId: (
          await stack.ownerQuery(`SELECT publisher_id FROM core.agent_definitions LIMIT 1`)
        ).rows[0]?.['publisher_id'],
        stableKey: `alt-${randomUUID().slice(0, 8)}`,
        displayName: 'Alt route agent',
      },
      platformHeaders('ws3-hc-alt-def'),
    );
    const altVer = await stack.post(
      `/v1/admin/agent-definitions/${String(altDef.body['definitionId'])}/versions`,
      { versionLabel: '1.0.0', executableSha256: EXEC_SHA, manifestSha256: MANIFEST_SHA },
      platformHeaders('ws3-hc-alt-ver'),
    );
    const altInst = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids.tenantA,
        definitionId: altDef.body['definitionId'],
        versionId: altVer.body['versionId'],
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders('ws3-hc-alt-inst'),
    );
    const altDep = await stack.post(
      '/v1/admin/deployments',
      {
        tenantId: stack.ids.tenantA,
        installationId: altInst.body['installationId'],
        poolId: poolRow.rows[0]?.['pool_id'],
      },
      platformHeaders('ws3-hc-alt-dep'),
    );
    const altDepId = String(altDep.body['deploymentId']);
    const predecessor = String(query.body['workItemId']);
    const successorWork = randomUUID();
    const successorDispatch = randomUUID();
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
         $1::uuid, $2::uuid, $3::uuid, 'task', NULL, $4::uuid, $5::uuid, $6::uuid, 2,
         $7::uuid, $8::uuid, NULL, NULL, NULL, '{}'::jsonb, NULL
       );`,
      [
        stack.ids.tenantA,
        successorWork,
        successorDispatch,
        caseId,
        taskId,
        poolRow.rows[0]?.['pool_id'],
        query.body['rootWorkItemId'],
        predecessor,
      ],
    );
    await stack.publishPending();
    const { resource } = await claimAndParse(stack, successorDispatch, 'ws3-hc-route-claim');
    expect(resource.route.deploymentId).toBe(pinnedDeployment);
    expect(resource.route.deploymentId).not.toBe(altDepId);
    expect(resource.input.sha256).toBe(input.sha256);
  });

  it('rejects explicit dispatch when worker lacks pool membership', async () => {
    const tenantBDispatch = randomUUID();
    const tenantBWork = randomUUID();
    const caseB = await stack.post(
      '/v1/cases',
      { title: 'Pool isolation case' },
      stack.bev('ws3-hc-pool-case'),
    );
    const taskB = await stack.post(
      `/v1/cases/${String(caseB.body['caseId'])}/tasks`,
      { title: 'Pool isolation task' },
      stack.bev('ws3-hc-pool-task'),
    );
    const poolRow = await stack.ownerQuery(
      `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid LIMIT 1`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `INSERT INTO core.work_items (
         tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation,
         root_work_item_id
       ) VALUES ($1::uuid, $2::uuid, 'task', $3::uuid, $4::uuid, $5::uuid, 'queued', 1, $2::uuid)`,
      [
        stack.ids.tenantB,
        tenantBWork,
        caseB.body['caseId'],
        taskB.body['taskId'],
        poolRow.rows[0]?.['pool_id'],
      ],
    );
    await stack.ownerQuery(
      `INSERT INTO core.queue_dispatches (
         tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'agentdb.work', $4, 1, 'published')`,
      [stack.ids.tenantB, tenantBDispatch, tenantBWork, `job:${tenantBDispatch}`],
    );
    await stack.admitFixtureDispatch(tenantBDispatch);
    const denied = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-hc-pool-claim'),
    );
    // An untargeted poll can also encounter another tenant-A test job. Tenant-fair ordering
    // may also hand the poll tenant B's job first, which the pool check refuses with 404.
    expect([201, 204, 400, 404]).toContain(denied.status);
    if (denied.status === 201) expect(denied.body['dispatchId']).not.toBe(tenantBDispatch);
    const tenantBAttempts = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.work_attempts WHERE dispatch_id=$1::uuid`,
      [tenantBDispatch],
    );
    expect(tenantBAttempts.rows[0]?.['n']).toBe(0);
    // Remove the unclaimable tenant B job so it cannot head-block later claims in this file.
    await stack.queueFixtureQuery(`DELETE FROM pgboss.job WHERE data->>'dispatchId' = $1`, [
      tenantBDispatch,
    ]);
  });

  it('does not grant runtime roles execute on claim helpers', async () => {
    const rows = await stack.ownerQuery(
      `SELECT p.proname,
              has_function_privilege('agentdb_api', p.oid, 'EXECUTE') AS api_exec,
              has_function_privilege('agentdb_coordinator', p.oid, 'EXECUTE') AS coord_exec,
              has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec
         FROM pg_proc p
        WHERE p.oid = ANY (ARRAY[
          'core.gen_bearer_secret_32()'::regprocedure,
          'core.claim_redact_for_idempotency(jsonb)'::regprocedure,
          'core.claim_release_compatibility()'::regprocedure,
          'core.claim_fetch_delivery(uuid,text,bigint,text,text,integer)'::regprocedure,
          'core.claim_input_from_finalized(uuid,uuid)'::regprocedure,
          'core.claim_resolve_input_artifact(uuid,core.work_items,integer,uuid[])'::regprocedure,
          'core.claim_resolve_intake_id(uuid,uuid)'::regprocedure,
          'core.claim_route_from_installation(uuid,uuid,uuid,uuid,uuid,uuid)'::regprocedure,
          'core.claim_find_lineage_run(uuid,core.work_items,integer,uuid[])'::regprocedure,
          'core.claim_context_config_digest()'::regprocedure,
          'core.claim_render_context_line(record)'::regprocedure,
          'core.claim_compile_context(uuid,uuid,uuid)'::regprocedure,
          'core.claim_build_resume(uuid,core.work_items)'::regprocedure,
          'core.claim_assemble_resource(uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz)'::regprocedure
        ]::oid[])`,
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    for (const row of rows.rows) {
      expect(row['api_exec'], String(row['proname'])).toBe(false);
      expect(row['coord_exec'], String(row['proname'])).toBe(false);
      expect(row['public_exec'], String(row['proname'])).toBe(false);
    }
    const helper = await stack.ownerQuery(
      `SELECT to_regprocedure('core.assert_function_owner_only(regprocedure)') IS NULL AS absent`,
    );
    expect(helper.rows[0]?.['absent']).toBe(true);
  });

  it('rejects context manifests with more than 256 items without creating an attempt', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Many ctx' },
      stack.ada('ws3-hc-many-case'),
    );
    const caseId = String(opened.body['caseId']);
    const manifestId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.context_manifests (
         tenant_id, manifest_id, case_id, max_classification, classification_registry_version,
         budget_bytes, budget_items, budget_tokens
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'internal', 1, 65536, 512, 8192);`,
      [stack.ids.tenantA, manifestId, caseId],
    );
    await stack.ownerQuery(
      `WITH slots AS (SELECT generate_series(1, 257) AS pos),
            inserted AS (
              INSERT INTO core.context_items (
                tenant_id, item_id, item_version, authority_class, provenance, classification,
                classification_registry_version, content, content_sha256, byte_length
              )
              SELECT $1::uuid, gen_random_uuid(), 1, 'evidence', 'many', 'internal', 1,
                     'item-' || s.pos::text,
                     sha256(convert_to('evidence' || E'\\n' || 'many' || E'\\n' || 'item-' || s.pos::text, 'UTF8')),
                     octet_length('item-' || s.pos::text)
                FROM slots s
              RETURNING item_id, item_version, content
            )
       INSERT INTO core.context_manifest_items (
         tenant_id, manifest_id, position, item_id, item_version, authority_class
       )
       SELECT $1::uuid, $2::uuid, row_number() OVER (ORDER BY content)::int,
              item_id, item_version, 'evidence'
         FROM inserted;`,
      [stack.ids.tenantA, manifestId],
    );
    const taskId = String(
      (
        await stack.post(
          `/v1/cases/${caseId}/tasks`,
          { title: 'Many' },
          stack.ada('ws3-hc-many-task'),
        )
      ).body['taskId'],
    );
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-hc-many', 'many-input', {
      caseId,
      taskId,
    });
    expect(query.status).toBe(202);
    const before = await countAttempts(stack.ownerQuery);
    const claim = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-hc-many-claim'),
    );
    expect(claim.status).toBe(400);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
  });

  it('classifies inline resume checkpoint state as restricted (registry v1)', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-hc-res-restricted',
      'resume-restricted-input',
    );
    await stack.publishPending();
    const { claim: seedClaim } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-hc-res-restricted-seed',
    );
    const attemptToken = String(seedClaim.body['token']);
    const exec = await stack.post(
      `/v1/worker/attempts/${String(seedClaim.body['attemptId'])}/executions`,
      { generation: seedClaim.body['generation'] },
      stack.workerAttempt(attemptToken, 'ws3-hc-res-restricted-exec'),
    );
    expect(exec.status).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
      {
        generation: seedClaim.body['generation'],
        payload: { format: 'agentdb.checkpoint.v1', step: 1 },
      },
      stack.workerAttempt(attemptToken, 'ws3-hc-res-restricted-cp'),
    );
    expect(checkpoint.status).toBe(201);
    const checkpointId = String(checkpoint.body['checkpointId']);
    const priorExecutionId = String(exec.body['executionId']);
    const workItemId = randomUUID();
    const dispatchId = randomUUID();
    const poolRow = await stack.ownerQuery(
      `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid LIMIT 1`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
         $1::uuid, $2::uuid, $3::uuid, 'run', $4::uuid, NULL, NULL, $5::uuid, 2,
         $6::uuid, $7::uuid, NULL, $8::uuid, $9::uuid, '{}'::jsonb, NULL
       );`,
      [
        stack.ids.tenantA,
        workItemId,
        dispatchId,
        query.body['runId'],
        poolRow.rows[0]?.['pool_id'],
        query.body['rootWorkItemId'],
        query.body['workItemId'],
        checkpointId,
        priorExecutionId,
      ],
    );
    await stack.publishPending();
    const { resource } = await claimAndParse(stack, dispatchId, 'ws3-hc-res-restricted-claim');
    expect(resource.resume).toBeDefined();
    expect(resource.resume).toMatchObject({
      classification: 'restricted',
      classificationRegistryVersion: 1,
      checkpointFormat: 'agentdb.checkpoint.v1',
      priorExecutionId,
    });
    expect(resource.resume?.classification).not.toBe('internal');
  });

  it('rejects resume claims missing priorExecutionId without creating an attempt', async () => {
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-hc-resume', 'resume-input');
    const { claim: seedClaim } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-hc-resume-seed',
    );
    const workItemId = randomUUID();
    const dispatchId = randomUUID();
    const checkpointId = randomUUID();
    const poolRow = await stack.ownerQuery(
      `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid LIMIT 1`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `INSERT INTO core.checkpoints (
         tenant_id, checkpoint_id, attempt_id, payload
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::jsonb)`,
      [
        stack.ids.tenantA,
        checkpointId,
        seedClaim.body['attemptId'],
        JSON.stringify({ format: 'agentdb.checkpoint.v1', step: 1 }),
      ],
    );
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
         $1::uuid, $2::uuid, $3::uuid, 'run', $4::uuid, NULL, NULL, $5::uuid, 2,
         $6::uuid, $7::uuid, NULL, $8::uuid, NULL, '{}'::jsonb, 'claimed'
       );`,
      [
        stack.ids.tenantA,
        workItemId,
        dispatchId,
        query.body['runId'],
        poolRow.rows[0]?.['pool_id'],
        query.body['rootWorkItemId'],
        query.body['workItemId'],
        checkpointId,
      ],
    );
    await stack.admitFixtureDispatch(dispatchId);
    const before = await countAttempts(stack.ownerQuery);
    const claim = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-hc-resume-claim'),
    );
    expect(claim.status).toBe(400);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
  });
});
