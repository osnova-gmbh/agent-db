import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiQueueDeliveryPort } from '@agentdb/application';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { parseAdmitProcessingIntakeRequest } from '../../packages/contracts/src/processing.ts';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  createApiQueueDelivery,
  createApiRequestUnitOfWork,
} from '../../packages/database/src/index.ts';
import { expectOperationResponse } from './contract-response.helpers.ts';

/**
 * The bodies of query admission, task resume, the task commands and the worker claim of a
 * managed intake row, checked against the HTTP contract schemas that generated clients
 * decode them with. Each command runs through the API's own ports on agentdb_api (the
 * queue delivery for admissions, claims and attempt settlement, the request unit of work
 * for the task and worker step routes) on a fresh PostgreSQL 17 that boots the migration
 * chain, and runs a second time with the same Idempotency-Key, which answers the body that
 * core.finish_idempotency stored. Set AGENTDB_EXTERNAL_PG=1 to use an already running
 * server on AGENTDB_EXTERNAL_PG_PORT.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_work_response_contract_do_not_print';
const testPort = process.env['AGENTDB_WORK_RESPONSE_TEST_PORT'] ?? '55493';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const containerName = `agentdb-work-response-${randomUUID().slice(0, 8)}`;

type Body = Record<string, unknown>;
type Identity = Parameters<ApiQueueDeliveryPort['claim']>[0];

const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(external ? (process.env['AGENTDB_EXTERNAL_PG_PORT'] ?? '55447') : testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function superuser(sql: string, values: unknown[] = []): Promise<pg.QueryResult> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    return await client.query(sql, values);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const value of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', value);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 60_000;
  let ready = 0;
  while (Date.now() < deadline) {
    const ok = await superuser('SELECT 1')
      .then(() => true)
      .catch(() => false);
    // The official image restarts once after initdb; require two consecutive successes.
    ready = ok ? ready + 1 : 0;
    if (ready >= 2) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`PostgreSQL container ${containerName} did not become ready in time`);
}

async function insert(table: string, row: Body): Promise<void> {
  const keys = Object.keys(row);
  await superuser(
    `INSERT INTO core.${table} (${keys.join(', ')})
     VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(row),
  );
}

// --- Fixture: one tenant, two members, a pool worker and two deployed agents. ---
const tenantId = randomUUID();
const [ada, cam, agent, worker] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const publisherId = randomUUID();

/** One agent definition, version and installation, deployed to a pool of its own. */
async function deployAgent(slug: string) {
  const [definitionId, versionId, installationId, poolId] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  await insert('agent_definitions', {
    tenant_id: tenantId,
    definition_id: definitionId,
    publisher_id: publisherId,
    slug,
    display_name: slug,
  });
  await insert('agent_versions', {
    tenant_id: tenantId,
    version_id: versionId,
    definition_id: definitionId,
    semantic_version: '1.0.0',
    status: 'published',
    artifact_digest: Buffer.from(sha(`${slug} executable`), 'hex'),
    config_fingerprint: { manifestSha256: sha(`${slug} manifest`) },
  });
  await insert('agent_installations', {
    tenant_id: tenantId,
    installation_id: installationId,
    definition_id: definitionId,
    version_id: versionId,
    principal_id: agent,
  });
  await insert('deployment_pools', {
    tenant_id: tenantId,
    pool_id: poolId,
    slug,
    display_name: slug,
  });
  await insert('agent_deployments', {
    tenant_id: tenantId,
    definition_id: definitionId,
    installation_id: installationId,
    pool_id: poolId,
  });
  return { installationId, poolId };
}

let pool: pg.Pool | undefined;
let shapes: { installationId: string; poolId: string };
let intake: { installationId: string; poolId: string; workerId: string };

// --- The API's ports, composed as the API runtime composes them. ---
const identity = (principalId = ada) => ({
  scope: 'tenant' as const,
  tenantId,
  principalId,
  requestId: randomUUID(),
  correlationId: randomUUID(),
});
const unitOfWork = () => createApiRequestUnitOfWork(pool!);
const delivery = () => createApiQueueDelivery(pool!);
const command = async (name: string, input: Body, key: string = randomUUID()) =>
  (await unitOfWork().run(identity(), (s) =>
    s.commands.execute({ name, input: { ...input, idempotencyKey: key } }),
  )) as Body;
const admit = async (input: Body, key: string) =>
  (await delivery().admit(identity(), 'queries.accept', input, key)) as Body;
// The first answer and its replay both conform, and the replay repeats the answer.
const answeredTwice = async (
  operationId: string,
  run: (key: string) => Promise<Body>,
): Promise<Body> => {
  const key = randomUUID();
  const first = await run(key);
  expectOperationResponse(operationId, first);
  const replay = await run(key);
  expectOperationResponse(operationId, replay);
  expect(replay).toEqual(first);
  return first;
};

describe('PG work and run responses on the HTTP contract', () => {
  beforeAll(async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    if (!external) await startEphemeralPostgres();
    for (const sql of provisionRoleStatements(env)) await superuser(sql);
    await superuser('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
    await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
    pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
    pool.on('error', () => undefined);

    await insert('tenants', { tenant_id: tenantId, slug: 'shapes', display_name: 'Shapes' });
    await insert('workspaces', {
      tenant_id: tenantId,
      slug: 'default',
      display_name: 'Default',
      is_default: true,
    });
    for (const [principalId, kind] of [
      [ada, 'user'],
      [cam, 'user'],
      [agent, 'agent'],
      [worker, 'service'],
    ] as const)
      await insert('principals', { principal_id: principalId, kind, display_name: kind });
    for (const principalId of [ada, cam])
      await insert('memberships', {
        tenant_id: tenantId,
        principal_id: principalId,
        role_name: 'member',
      });
    await insert('publishers', {
      tenant_id: tenantId,
      publisher_id: publisherId,
      slug: 'pub',
      display_name: 'Pub',
    });
    shapes = await deployAgent('shape-agent');
    const deployed = await deployAgent('intake-agent');
    const workerId = randomUUID();
    await insert('pool_workers', {
      tenant_id: tenantId,
      worker_id: workerId,
      pool_id: deployed.poolId,
      principal_id: worker,
      worker_name: 'intake-worker',
      token_sha256: Buffer.from(sha('intake-worker token'), 'hex'),
    });
    intake = { ...deployed, workerId };
  }, 120_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    if (!external)
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  }, 60_000);

  it('answers admission, resume and the task commands in their contract shapes, also on replay', async () => {
    const { installationId } = shapes;
    const opened = await command('cases.create', { title: 'Contract shapes' });
    const caseId = String(opened['caseId']);
    const task = async (title: string) => {
      const created = await command('tasks.create', { caseId, title });
      expectOperationResponse('createTask', created);
      return String(created['taskId']);
    };

    // --- POST /v1/queries: a bare run and a run on a ready case task. ---
    const run = await answeredTwice('acceptQuery', (key) =>
      admit({ installationId, inputText: 'bare run', inputAttachments: [] }, key),
    );
    expect(run).toMatchObject({
      parentShape: 'run',
      workItemId: run['itemId'],
      dispatchId: run['itemId'],
      rootWorkItemId: run['itemId'],
    });
    const resumable = await task('resume');
    const admitted = await answeredTwice('acceptQuery', (key) =>
      admit(
        {
          installationId,
          caseId,
          taskId: resumable,
          inputText: 'task run',
          inputAttachments: [],
        },
        key,
      ),
    );
    const admittedItem = String(admitted['itemId']);
    expect(admitted).toMatchObject({
      parentShape: 'run_plus_task',
      workItemId: admittedItem,
      dispatchId: admittedItem,
      rootWorkItemId: admittedItem,
    });
    const queued = await superuser(
      'SELECT item_id, root_item_id, run_id FROM core.queue WHERE tenant_id = $1 AND item_id = $2',
      [tenantId, admittedItem],
    );
    expect(queued.rows).toEqual([
      { item_id: admittedItem, root_item_id: admittedItem, run_id: admitted['runId'] },
    ]);

    // --- POST /v1/tasks/{taskId}/resume on the parked leaf of the admitted run. ---
    // The worker path (claim, execution, checkpoint, park) belongs to 20261218000450;
    // its end state is written here directly, as case-task-wait-run-queue does.
    const [attemptId, executionId, checkpointId] = [randomUUID(), randomUUID(), randomUUID()];
    const runId = String(admitted['runId']);
    await insert('work_attempts', {
      tenant_id: tenantId,
      attempt_id: attemptId,
      work_item_id: admittedItem,
      run_id: runId,
      generation: 1,
      attempt_token_sha256: Buffer.alloc(32, 1),
      lifecycle: 'parked',
      lease_expires_at: new Date(),
      finished_at: new Date(),
    });
    await insert('executions', {
      tenant_id: tenantId,
      execution_id: executionId,
      run_id: runId,
      work_item_id: admittedItem,
      attempt_id: attemptId,
      generation: 1,
      status: 'parked',
    });
    await insert('checkpoints', {
      tenant_id: tenantId,
      checkpoint_id: checkpointId,
      run_id: runId,
      work_item_id: admittedItem,
      attempt_id: attemptId,
      execution_id: executionId,
      generation: 1,
      state: { format: 'agentdb.checkpoint.v2' },
      state_sha256: Buffer.alloc(32, 2),
    });
    await superuser(
      `UPDATE core.queue SET state = 'parked', attempt_count = 1,
          payload = payload || jsonb_build_object('resume', jsonb_build_object(
            'checkpointId', $3::text, 'priorExecutionId', $4::text))
        WHERE tenant_id = $1 AND item_id = $2`,
      [tenantId, admittedItem, checkpointId, executionId],
    );
    await superuser(
      `UPDATE core.runs SET lifecycle = 'waiting' WHERE tenant_id = $1 AND run_id = $2`,
      [tenantId, runId],
    );
    await superuser(
      `UPDATE core.tasks SET lifecycle = 'running' WHERE tenant_id = $1 AND task_id = $2`,
      [tenantId, resumable],
    );
    const resumed = await answeredTwice('resumeTask', (key) =>
      command('tasks.resume', { taskId: resumable }, key),
    );
    const continuation = String(resumed['itemId']);
    expect(continuation).not.toBe(admittedItem);
    expect(resumed).toMatchObject({
      taskId: resumable,
      caseId,
      runId,
      parentShape: 'run_plus_task',
      checkpointId,
      priorExecutionId: executionId,
      workItemId: continuation,
      dispatchId: continuation,
      rootWorkItemId: admittedItem,
      supersedesWorkItemId: admittedItem,
    });
    const successor = await superuser(
      `SELECT parent_item_id, root_item_id, state FROM core.queue
        WHERE tenant_id = $1 AND item_id = $2`,
      [tenantId, continuation],
    );
    expect(successor.rows).toEqual([
      { parent_item_id: admittedItem, root_item_id: admittedItem, state: 'ready' },
    ]);

    // --- The task commands answer TaskResource for the task they changed. ---
    const worked = await task('transition');
    const transitioned = await answeredTwice('transitionTask', (key) =>
      command(
        'tasks.transition',
        { taskId: worked, expectedVersion: 1, lifecycle: 'in_progress' },
        key,
      ),
    );
    expect(transitioned).toMatchObject({
      taskId: worked,
      caseId,
      title: 'transition',
      lifecycle: 'in_progress',
      version: 2,
    });
    const assigned = await answeredTwice('assignTask', (key) =>
      command('tasks.assign', { taskId: worked, principalId: cam }, key),
    );
    expect(assigned).toMatchObject({
      taskId: worked,
      caseId,
      title: 'transition',
      lifecycle: 'in_progress',
      version: 2,
      principalId: cam,
      assignmentId: expect.any(String),
    });
    const predecessor = await task('predecessor');
    const blocked = await task('successor');
    const depended = await answeredTwice('addTaskDependency', (key) =>
      command('tasks.depend', { taskId: blocked, predecessorTaskId: predecessor }, key),
    );
    expect(depended).toMatchObject({
      taskId: blocked,
      caseId,
      title: 'successor',
      lifecycle: 'blocked',
      version: 2,
      successorId: blocked,
      predecessorId: predecessor,
      dependencyId: expect.any(String),
    });
  }, 120_000);

  it('claims a managed intake row as a ClaimResource and settles it only by its outcome', async () => {
    const workerIdentity: Identity = {
      scope: 'worker',
      principalId: worker,
      tenantId,
      workerId: intake.workerId,
      workerPoolId: intake.poolId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    const attemptOf = (claim: Body): Identity => ({
      ...workerIdentity,
      requestId: randomUUID(),
      attemptId: String(claim['attemptId']),
      attemptToken: String(claim['token']),
    });
    const claimNext = async (key: string) =>
      (await delivery().claim(workerIdentity, intake.poolId, key)) as Body;
    const finalized = async (content: string) => {
      const artifactId = randomUUID();
      await insert('artifacts', {
        tenant_id: tenantId,
        artifact_id: artifactId,
        content_sha256: Buffer.from(sha(content), 'hex'),
        byte_size: Buffer.byteLength(content),
        media_type: 'application/json',
        storage_backend: 'inline',
        storage_handle: `inline:${artifactId}`,
        classification: 'internal',
        status: 'finalized',
        created_by_principal_id: ada,
        finalized_at: new Date(),
      });
      return { artifactId, sha256: sha(content), byteLength: Buffer.byteLength(content) };
    };
    // POST /v1/processing-items/admit, parsed as the route parses it.
    const admitIntake = async (content: string) => {
      const source = await finalized(content);
      const artifact = {
        sha256: source.sha256,
        byteLength: source.byteLength,
        mediaType: 'application/json',
      };
      const request = parseAdmitProcessingIntakeRequest({
        namespace: 'contract.intake',
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: sha('intake configuration'),
        installationId: intake.installationId,
        intake: {
          source: 'mailbox',
          externalEventId: `event-${content}`,
          artifactId: source.artifactId,
          artifact: { ...artifact, classification: 'internal' },
          sourceType: 'email',
        },
        inputAttachments: [{ artifactId: source.artifactId, ...artifact }],
        maxAttempts: 3,
        retryDelaySeconds: 30,
      });
      const item = (await delivery().admit(
        identity(),
        'processing.admit',
        request,
        randomUUID(),
      )) as Body;
      return { item, source };
    };
    const step = async (claim: Body, name: string, input: Body) =>
      (await unitOfWork().run(attemptOf(claim), (s) =>
        s.commands.execute({
          name,
          input: { generation: claim['generation'], idempotencyKey: randomUUID(), ...input },
        }),
      )) as Body;
    const parkable = async (claim: Body) => {
      const started = await step(claim, 'worker.executions.start', {
        attemptId: claim['attemptId'],
      });
      const checkpoint = await step(claim, 'worker.checkpoint', {
        executionId: started['executionId'],
        payload: {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'contract', value: 1 },
          pendingWaits: [],
        },
      });
      return String(checkpoint['checkpointId']);
    };
    const settle = async (claim: Body, outcome: string) => {
      const result = await finalized(`result-${randomUUID()}`);
      return (await delivery().mutate(
        attemptOf(claim),
        'processing.outcome',
        String(claim['attemptId']),
        {
          generation: claim['generation'],
          outcome,
          reasonCode: 'contract',
          resultArtifactId: result.artifactId,
        },
        randomUUID(),
      )) as Body;
    };
    const rows = async (root: string) =>
      (
        await superuser(
          `SELECT item_id, kind, state FROM core.queue
            WHERE tenant_id = $1 AND (item_id = $2 OR root_item_id = $2) ORDER BY generation`,
          [tenantId, root],
        )
      ).rows;

    // --- POST /v1/worker/claims on a managed intake row, and its replay. ---
    const { item, source } = await admitIntake('first');
    const processingId = String(item['processingId']);
    const first = await claimNext('intake-claim-1');
    expectOperationResponse('claimWork', first);
    const claim = parseClaimResource(first);
    expect(first['kind']).toBe('intake');
    expect(claim.workItemId).toBe(processingId);
    expect(claim.parents).toEqual({
      parentShape: 'run',
      runId: claim.runId,
      intakeId: item['intakeId'],
    });
    const commitment = {
      artifactId: source.artifactId,
      sha256: source.sha256,
      byteLength: source.byteLength,
      mediaType: 'application/json',
      classification: 'internal',
      classificationRegistryVersion: 1,
    };
    expect(claim.input).toEqual({
      ...commitment,
      delivery: {
        fetch: {
          ...commitment,
          operationId: 'getClaimArtifactContent',
          authorization: 'attempt',
          pathTemplate: '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content',
        },
      },
    });
    expect(claim.context.manifest).toMatchObject({ itemCount: 0, items: [] });
    expect(claim.context.snapshot.delivery).toEqual({
      inlineUtf8: '{"contextVersion":1,"items":[]}',
    });
    expect(claim.processing).toEqual({
      processingId,
      namespace: 'contract.intake',
      contentSha256: source.sha256,
      configurationSha256: sha('intake configuration'),
      sourceArtifactId: source.artifactId,
      attempts: 1,
      maxAttempts: 3,
    });
    const replay = await claimNext('intake-claim-1');
    expectOperationResponse('claimWork', replay);
    expect(replay['token']).not.toBe(first['token']);
    expect(replay).toEqual({ ...first, token: replay['token'] });

    // The attempt reads the committed source through the fetch its claim names.
    const fetched = (await unitOfWork().run(attemptOf(replay), (s) =>
      s.queries.execute({
        name: 'worker.artifacts.get',
        input: {
          attemptId: claim.attemptId,
          artifactId: source.artifactId,
          attemptToken: replay['token'],
        },
      }),
    )) as Body;
    expect(fetched).toMatchObject({ artifactId: source.artifactId, sha256: source.sha256 });

    // --- A managed attempt does not park; its processing outcome records the result. ---
    const checkpointId = await parkable(replay);
    await expect(
      delivery().mutate(
        attemptOf(replay),
        'park',
        claim.attemptId,
        { generation: claim.generation, checkpointId },
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: 'invalid_transition' });
    expect(await rows(processingId)).toEqual([
      { item_id: processingId, kind: 'intake', state: 'claimed' },
    ]);
    const settled = await settle(replay, 'completed');
    expectOperationResponse('settleProcessingAttempt', settled);
    expect(settled).toMatchObject({
      processingId,
      workItemId: processingId,
      dispatchId: processingId,
      runId: claim.runId,
      state: 'completed',
      reasonCode: 'contract',
    });

    // --- Why: core.cmd_park_attempt alone continues the row as kind 'work'. ---
    const second = await admitIntake('second');
    const secondId = String(second.item['processingId']);
    const parkedClaim = await claimNext('intake-claim-2');
    expect(parkedClaim['workItemId']).toBe(secondId);
    const secondCheckpoint = await parkable(parkedClaim);
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('agentdb.scope', 'worker', true),
                set_config('agentdb.tenant_id', $1, true),
                set_config('agentdb.principal_id', $2, true),
                set_config('agentdb.worker_id', $3, true),
                set_config('agentdb.attempt_id', $4, true)`,
        [tenantId, worker, intake.workerId, parkedClaim['attemptId']],
      );
      await client.query('SELECT core.cmd_park_attempt($1, $2, $3, $4, $5)', [
        parkedClaim['attemptId'],
        parkedClaim['generation'],
        secondCheckpoint,
        'raw-park',
        Buffer.from(sha('raw-park'), 'hex'),
      ]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const continued = await rows(secondId);
    expect(continued).toEqual([
      { item_id: secondId, kind: 'intake', state: 'done' },
      { item_id: expect.any(String), kind: 'work', state: 'ready' },
    ]);
    const successorClaim = await claimNext('intake-claim-3');
    expect(successorClaim).toMatchObject({ workItemId: continued[1]!['item_id'], kind: 'work' });
    await expect(settle(successorClaim, 'completed')).rejects.toMatchObject({
      code: 'not_found',
    });
  }, 120_000);

  it('binds an intake source at admission only for its uploader, and serves it to the claim (#547 C-1)', async () => {
    const workerIdentity: Identity = {
      scope: 'worker',
      principalId: worker,
      tenantId,
      workerId: intake.workerId,
      workerPoolId: intake.poolId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    const upload = async (content: string, createdBy: string) => {
      const artifactId = randomUUID();
      await insert('artifacts', {
        tenant_id: tenantId,
        artifact_id: artifactId,
        content_sha256: Buffer.from(sha(content), 'hex'),
        byte_size: Buffer.byteLength(content),
        media_type: 'application/json',
        storage_backend: 'inline',
        storage_handle: `inline:${artifactId}`,
        classification: 'internal',
        status: 'finalized',
        created_by_principal_id: createdBy,
        finalized_at: new Date(),
      });
      return { artifactId, sha256: sha(content), byteLength: Buffer.byteLength(content) };
    };
    type Upload = Awaited<ReturnType<typeof upload>>;
    // POST /v1/processing-items/admit, parsed as the route parses it.
    const admitAs = async (principalId: string, source: Upload, namespace = 'contract.binding') => {
      const artifact = {
        sha256: source.sha256,
        byteLength: source.byteLength,
        mediaType: 'application/json',
      };
      return (await delivery().admit(
        identity(principalId),
        'processing.admit',
        parseAdmitProcessingIntakeRequest({
          namespace,
          sourceArtifactId: source.artifactId,
          contentSha256: source.sha256,
          configurationSha256: sha('intake configuration'),
          installationId: intake.installationId,
          intake: {
            source: 'mailbox',
            externalEventId: `binding-${randomUUID()}`,
            artifactId: source.artifactId,
            artifact: { ...artifact, classification: 'internal' },
            sourceType: 'email',
          },
          inputAttachments: [{ artifactId: source.artifactId, ...artifact }],
        }),
        randomUUID(),
      )) as Body;
    };
    const binding = async (artifactId: string) =>
      (
        await superuser('SELECT run_id, work_item_id FROM core.artifacts WHERE artifact_id = $1', [
          artifactId,
        ])
      ).rows[0];

    // Cam's private upload. Ada names it by id and sha256: refused, and it stays unbound.
    const private_ = await upload('cam private upload', cam);
    await expect(admitAs(ada, private_)).rejects.toMatchObject({ code: 'not_found' });
    expect(await binding(private_.artifactId)).toEqual({ run_id: null, work_item_id: null });
    // Cam's own admission of it is unaffected and binds it to the new work item.
    const item = await admitAs(cam, private_);
    const processingId = String(item['processingId']);
    expect(await binding(private_.artifactId)).toEqual({
      run_id: null,
      work_item_id: processingId,
    });
    // Once bound, no other intake can bind it, not even its uploader's (#547 C-2).
    await expect(admitAs(cam, private_, 'contract.binding.other')).rejects.toMatchObject({
      code: 'not_found',
    });
    // The claim binds the run, and the claiming attempt reads the source through its fetch.
    const claim = (await delivery().claim(workerIdentity, intake.poolId, randomUUID())) as Body;
    expect(claim['workItemId']).toBe(processingId);
    expect(await binding(private_.artifactId)).toEqual({
      run_id: claim['runId'],
      work_item_id: processingId,
    });
    const fetched = (await unitOfWork().run(
      {
        ...workerIdentity,
        requestId: randomUUID(),
        attemptId: String(claim['attemptId']),
        attemptToken: String(claim['token']),
      },
      (s) =>
        s.queries.execute({
          name: 'worker.artifacts.get',
          input: {
            attemptId: claim['attemptId'],
            artifactId: private_.artifactId,
            attemptToken: claim['token'],
          },
        }),
    )) as Body;
    expect(fetched).toMatchObject({ artifactId: private_.artifactId, sha256: private_.sha256 });
  }, 120_000);

  it('binds an uploaded query input only for its creator or a tenant administrator', async () => {
    const { installationId } = shapes;
    const boss = randomUUID();
    await insert('principals', { principal_id: boss, kind: 'user', display_name: 'admin' });
    await insert('memberships', {
      tenant_id: tenantId,
      principal_id: boss,
      role_name: 'tenant_admin',
    });
    // A finalized upload, as cogit submit leaves it before POST /v1/queries names its sha256.
    const upload = async (content: string, createdBy: string, finalizedAt = new Date()) => {
      const artifactId = randomUUID();
      await insert('artifacts', {
        tenant_id: tenantId,
        artifact_id: artifactId,
        content_sha256: Buffer.from(sha(content), 'hex'),
        byte_size: Buffer.byteLength(content),
        media_type: 'text/plain',
        storage_backend: 'inline',
        storage_handle: `inline:${artifactId}`,
        classification: 'internal',
        status: 'finalized',
        created_by_principal_id: createdBy,
        finalized_at: finalizedAt,
      });
      return artifactId;
    };
    const query = async (principalId: string, content: string) =>
      (await delivery().admit(
        identity(principalId),
        'queries.accept',
        { installationId, inputSha256: sha(content), inputAttachments: [] },
        randomUUID(),
      )) as Body;
    const binding = async (artifactId: string) =>
      (
        await superuser('SELECT run_id, work_item_id FROM core.artifacts WHERE artifact_id = $1', [
          artifactId,
        ])
      ).rows[0];
    const boundTo = (run: Body) => ({ run_id: run['runId'], work_item_id: run['itemId'] });
    const unbound = { run_id: null, work_item_id: null };

    // Cam's upload. Ada names its sha256: refused, and the upload stays unbound for cam.
    const camText = `cam query input ${randomUUID()}`;
    const camUpload = await upload(camText, cam);
    await expect(query(ada, camText)).rejects.toMatchObject({ code: 'not_found' });
    expect(await binding(camUpload)).toEqual(unbound);
    const camRun = await query(cam, camText);
    expectOperationResponse('acceptQuery', camRun);
    expect(await binding(camUpload)).toEqual(boundTo(camRun));

    // The same content uploaded by ada and, later, by cam: ada's query binds her own upload,
    // not cam's newer one.
    const sharedText = `shared query input ${randomUUID()}`;
    const adaUpload = await upload(sharedText, ada, new Date(Date.now() - 60_000));
    const camCopy = await upload(sharedText, cam);
    const adaRun = await query(ada, sharedText);
    expect(await binding(adaUpload)).toEqual(boundTo(adaRun));
    expect(await binding(camCopy)).toEqual(unbound);
    // Nothing of ada's is left to bind.
    await expect(query(ada, sharedText)).rejects.toMatchObject({ code: 'not_found' });
    expect(await binding(camCopy)).toEqual(unbound);
    // A tenant administrator admits a member's unbound upload.
    const bossRun = await query(boss, sharedText);
    expect(await binding(camCopy)).toEqual(boundTo(bossRun));
    await expect(query(boss, sharedText)).rejects.toMatchObject({ code: 'not_found' });
  }, 120_000);
});
