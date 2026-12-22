import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { withMigratorClient } from '../../packages/db-core/src/migration/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { adaptMigratorClient } from '../../packages/database/src/commands/module-control.ts';
import { expectOperationResponse } from './contract-response.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * The responses of the installed trial's CLI path and of the template's round trips, read
 * over HTTP from the API stack and checked against the contract schemas that generated
 * clients decode them with:
 *  - publish and deploy: installation successor, tenant module apply, worker module readiness;
 *  - submit and inspect: artifact upload (allocate, content, finalize), query admission, run,
 *    run events, run result, result artifact and its content;
 *  - the root leg: claim, execution start, runtime audit, processing stage, checkpoint,
 *    execution artifact, completion, and for a managed intake row its processing outcome
 *    and the processing item read back;
 *  - the approval leg: a human wait on the claimed task, park, the wait's resolution, task
 *    resume and the continuation claim.
 * Each command runs a second time with the same Idempotency-Key and each read runs twice;
 * both answers conform. Execution start and checkpoint creation answer once: the API keeps
 * no replay for them (a second start is refused while the first execution runs, and a
 * second checkpoint is a new one). Governance decision and hook routes are out of scope.
 */
type Body = Record<string, unknown>;
type Answer = { status: number; body: Body };

const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

let stack: QueryWaitStack;
let apiPool: pg.Pool | undefined;

// Both answers conform and have the expected status. `same` compares what a replay repeats.
async function answeredTwice(
  operationId: string,
  status: number,
  call: (key: string) => Promise<Answer>,
  same: (body: Body) => unknown = (body) => body,
): Promise<Body> {
  const key = randomUUID();
  const first = await call(key);
  expect(first.status, JSON.stringify(first.body)).toBe(status);
  expectOperationResponse(operationId, first.body);
  const replay = await call(key);
  expect(replay.status, JSON.stringify(replay.body)).toBe(status);
  expectOperationResponse(operationId, replay.body);
  expect(same(replay.body)).toEqual(same(first.body));
  return first.body;
}

// A command the API does not key: its one answer conforms.
async function answered(operationId: string, status: number, answer: Promise<Answer>) {
  const { status: actual, body } = await answer;
  expect(actual, JSON.stringify(body)).toBe(status);
  expectOperationResponse(operationId, body);
  return body;
}

// A read answers the same conforming body twice.
const readTwice = (operationId: string, read: () => Promise<Answer>) =>
  answeredTwice(operationId, 200, () => read());

// The parts of an answer a replay repeats: a claim replay issues a fresh token, and a
// runtime audit or processing stage replay says it was replayed.
const without = (key: string) => (body: Body) =>
  Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));
const withoutToken = without('token');
const withoutReplayed = without('replayed');

describe('PG installed-trial and round-trip responses on the HTTP contract', () => {
  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: 'trial-contract-' + randomUUID(),
      port: await freeResourcePort(),
      adminPort: await freeResourcePort(),
    });
  }, 300_000);

  afterAll(async () => {
    await apiPool?.end().catch(() => undefined);
    await stack?.stop();
  }, 120_000);

  it('answers the trial CLI path and the template round trips in their contract shapes', async () => {
    const { tenantA: tenantId, publisher: publisherId, agent, worker2 } = stack.ids;
    const platform = (key: string) => platformHeaders(key);
    const posted = async (path: string, body: Body) => {
      const result = await stack.post(path, body, platform(randomUUID()));
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      return result.body;
    };

    // --- cogit deploy: publish a definition, enrol the worker, install, deploy. ---
    const definition = await posted('/v1/admin/agent-definitions', {
      publisherId,
      stableKey: 'trial-contract',
      displayName: 'Trial contract',
    });
    const definitionId = String(definition['definitionId']);
    const executableSha256 = sha('trial executable');
    const manifestSha256 = sha('trial manifest');
    const version = await posted(`/v1/admin/agent-definitions/${definitionId}/versions`, {
      versionLabel: '1.0.0',
      executableSha256,
      manifestSha256,
    });
    const created = await posted('/v1/admin/pools', {
      definitionId,
      versionId: version['versionId'],
      name: 'trial-contract',
    });
    const poolId = String(created['poolId']);
    await stack.ownerQuery("UPDATE core.pool_workers SET status='revoked' WHERE principal_id=$1", [
      worker2,
    ]);
    const enrolled = await posted(`/v1/admin/pools/${poolId}/workers`, { principalId: worker2 });
    const names = await stack.ownerQuery(
      'SELECT worker_name FROM core.pool_workers WHERE worker_id=$1',
      [enrolled['workerId']],
    );
    const placeholder = await posted('/v1/admin/installations', {
      tenantId,
      definitionId,
      versionId: version['versionId'],
      agentPrincipalId: agent,
    });
    await posted('/v1/admin/deployments', {
      tenantId,
      installationId: placeholder['installationId'],
      poolId,
    });

    // --- POST /v1/admin/installations/{installationId}/successor ---
    const digest = `sha256:${manifestSha256}`;
    const token = `awt_${randomBytes(32).toString('base64url')}`;
    const successor = await answeredTwice('succeedInstallation', 201, (key) =>
      stack.post(
        `/v1/admin/installations/${String(placeholder['installationId'])}/successor`,
        {
          semanticVersion: '1.0.1',
          artifactDigest: executableSha256,
          manifestSha256,
          policySetDigest: digest,
          hookSpecDigest: digest,
          promptDigest: digest,
          modelId: 'disabled',
          workerTokens: [
            { workerName: String(names.rows[0]?.['worker_name']), tokenSha256: sha(token) },
          ],
        },
        platform(key),
      ),
    );
    expect(successor).toMatchObject({
      predecessorInstallationId: placeholder['installationId'],
      definitionId,
      predecessorLifecycle: 'retired',
    });
    const installationId = String(successor['installationId']);

    // --- POST /v1/admin/tenants/{tenantId}/modules/apply, through the API's request unit
    // of work with the module control plane composed as the API runtime composes it. The
    // same SQL at the same version answers `unchanged`. ---
    const admins = await stack.ownerQuery(
      "SELECT principal_id::text AS id FROM core.principals WHERE kind='platform_admin' AND status='active'",
    );
    const actorPrincipalId = String(admins.rows[0]?.['id']);
    apiPool = new pg.Pool({ ...stack.apiConnection, max: 2 });
    apiPool.on('error', () => undefined);
    const moduleControl = {
      withMigrator: adaptMigratorClient(withMigratorClient),
      config: { ...stack.apiConnection, user: 'agentdb_migrator' },
    };
    const moduleSql = `
CREATE TABLE IF NOT EXISTS trial_notes (
  tenant_id uuid NOT NULL,
  note_id uuid NOT NULL DEFAULT gen_random_uuid(),
  body text NOT NULL,
  PRIMARY KEY (tenant_id, note_id)
);
ALTER TABLE trial_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_notes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS trial_notes_isolation ON trial_notes;
CREATE POLICY trial_notes_isolation ON trial_notes
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
`;
    const apply = async (key: string) =>
      (await createApiRequestUnitOfWork(apiPool!, { moduleControl }).run(
        {
          scope: 'platform',
          principalId: actorPrincipalId,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        },
        (s) =>
          s.commands.execute({
            name: 'admin.modules.apply',
            input: {
              moduleKey: 'trial.notes',
              version: `sha256-${sha(moduleSql).slice(0, 16)}`,
              sql: moduleSql,
              tenantId,
              actorPrincipalId,
              requestId: key,
              idempotencyKey: key,
            },
          }),
      )) as Body;
    const applied = await apply(`deploy-trial.notes-${sha(moduleSql).slice(0, 32)}`);
    expectOperationResponse('applyTenantModule', applied);
    expect(applied['status']).toBe('applied');
    const unchanged = await apply(`deploy-trial.notes-${sha(moduleSql).slice(0, 32)}`);
    expectOperationResponse('applyTenantModule', unchanged);
    expect(unchanged).toMatchObject({ status: 'unchanged', revision: applied['revision'] });

    // --- GET /v1/worker/module-readiness ---
    const worker = (key: string) => stack.worker('worker-2', key);
    const readiness = await readTwice('getWorkerModuleReadiness', () =>
      stack.get(
        `/v1/worker/module-readiness?installationId=${installationId}`,
        worker(randomUUID()),
      ),
    );
    expect(readiness).toMatchObject({
      ready: true,
      installationId,
      deploymentId: successor['deploymentId'],
      poolId,
      cohortStatus: 'active',
    });

    // --- cogit submit: allocate, upload and finalize the input, then admit the query. ---
    const ada = (key: string) => stack.ada(key);
    const text = 'Summarise the trial input.';
    const bytes = Buffer.from(text, 'utf8');
    const upload = await answeredTwice('allocateArtifactUpload', 201, (key) =>
      stack.post(
        '/v1/artifact-uploads',
        {
          mediaType: 'text/plain',
          classification: 'internal',
          sha256: sha(bytes),
          byteLength: bytes.length,
        },
        ada(key),
      ),
    );
    const uploadId = String(upload['uploadId']);
    const put = await stack.putContent(
      `/v1/artifact-uploads/${uploadId}/content`,
      bytes,
      ada(randomUUID()),
    );
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expectOperationResponse('putArtifactUploadContent', put.body);
    expect(put.body).toMatchObject({ uploadId, sha256: sha(bytes), size: bytes.length });
    // The CLI repeats the upload on a retried submit; a second body conforms as well.
    const reput = await stack.putContent(
      `/v1/artifact-uploads/${uploadId}/content`,
      bytes,
      ada(randomUUID()),
    );
    if (reput.status === 200) expectOperationResponse('putArtifactUploadContent', reput.body);
    else expect(reput.status, JSON.stringify(reput.body)).toBe(404);
    const input = await answeredTwice('finalizeArtifactUpload', 200, (key) =>
      stack.post(
        `/v1/artifact-uploads/${uploadId}/finalize`,
        { sha256: sha(bytes), byteLength: bytes.length },
        ada(key),
      ),
    );
    expect(input).toMatchObject({ sha256: sha(bytes), byteLength: bytes.length });
    const accepted = await answeredTwice('acceptQuery', 202, (key) =>
      stack.post('/v1/queries', { installationId, input: { text, sha256: sha(bytes) } }, ada(key)),
    );
    const runId = String(accepted['runId']);
    const run = () => stack.get(`/v1/runs/${runId}`, ada(randomUUID()));
    expect(await readTwice('getRun', run)).toMatchObject({ runId, lifecycle: 'queued' });

    // --- The root leg: claim, execution, audit, stage, checkpoint, result, completion. ---
    // A claim replay answers the same attempt with a fresh token, which replaces the first.
    const claimed = async () => {
      let live: Body = {};
      await answeredTwice(
        'claimWork',
        201,
        async (key) => {
          const answer = await stack.post('/v1/worker/claims', { poolId }, worker(key));
          live = answer.body;
          return answer;
        },
        withoutToken,
      );
      return { ...parseClaimResource(live), kind: live['kind'] };
    };
    const attempt = (claim: { token: string }) => (key: string) =>
      stack.workerAttempt(claim.token, key, 'worker-2');
    const claim = await claimed();
    expect(claim).toMatchObject({ runId, kind: 'work' });
    const as = attempt(claim);
    const { generation } = claim;
    const started = await answered(
      'startExecution',
      201,
      stack.post(
        `/v1/worker/attempts/${claim.attemptId}/executions`,
        { generation },
        as(randomUUID()),
      ),
    );
    const executionId = String(started['executionId']);
    expect(started).toMatchObject({ attemptId: claim.attemptId, lifecycle: 'running' });
    const execution = `/v1/worker/executions/${executionId}`;
    const audited = await answeredTwice(
      'recordRuntimeAudit',
      201,
      (key) =>
        stack.post(
          `${execution}/audit-events`,
          { generation, eventKey: 'start', kind: 'lifecycle', phase: 'started', details: {} },
          as(key),
        ),
      withoutReplayed,
    );
    expect(audited).toMatchObject({ executionId, replayed: false });
    const staged = await answeredTwice(
      'recordProcessingEvent',
      201,
      (key) =>
        stack.post(
          `${execution}/processing-events`,
          { generation, stageKey: 'check', stageOrder: 1, status: 'started', details: {} },
          as(key),
        ),
      withoutReplayed,
    );
    expect(staged).toMatchObject({ executionId, stageKey: 'check', replayed: false });
    const checkpoint = await answered(
      'createCheckpoint',
      201,
      stack.post(
        `${execution}/checkpoints`,
        {
          generation,
          payload: {
            format: 'agentdb.checkpoint.v2',
            resumeFormat: 'agentdb.checkpoint.v2',
            cursor: { kind: 'trial', value: 'root' },
            completedActions: [],
            pendingWaits: [],
            pendingActions: [],
          },
        },
        as(randomUUID()),
      ),
    );
    expect(checkpoint).toMatchObject({ executionId, format: 'agentdb.checkpoint.v2' });
    const resultText = JSON.stringify({ outcome: 'completed', summary: text });
    const result = await answeredTwice('storeExecutionArtifact', 201, (key) =>
      stack.post(
        `${execution}/artifacts`,
        { generation, mediaType: 'application/json', content: resultText },
        as(key),
      ),
    );
    expect(result).toMatchObject({ sha256: sha(resultText) });
    const completed = await answeredTwice('completeAttempt', 200, (key) =>
      stack.post(
        `/v1/worker/attempts/${claim.attemptId}/complete`,
        { generation, resultSha256: sha(resultText) },
        as(key),
      ),
    );
    expect(completed).toMatchObject({ attemptId: claim.attemptId, runId });

    // --- cogit inspect: run, events, result, result artifact and its content. ---
    expect(await readTwice('getRun', run)).toMatchObject({ runId, lifecycle: 'succeeded' });
    const events = await readTwice('getRunEvents', () =>
      stack.get(`/v1/runs/${runId}/events?limit=64`, ada(randomUUID())),
    );
    expect(events).toMatchObject({ scopeId: runId, scopeKind: 'run' });
    expect((events['items'] as Body[]).map((item) => item['typeKey'])).toEqual(
      expect.arrayContaining(['runtime.audit', 'processing.stage']),
    );
    const runResult = await readTwice('getRunResult', () =>
      stack.get(`/v1/runs/${runId}/result`, ada(randomUUID())),
    );
    expect(runResult).toMatchObject({ runId, lifecycle: 'succeeded', sha256: sha(resultText) });
    const resultArtifactId = String(runResult['resultArtifactId']);
    expect(
      await readTwice('getArtifact', () =>
        stack.get(`/v1/artifacts/${resultArtifactId}`, ada(randomUUID())),
      ),
    ).toMatchObject({ artifactId: resultArtifactId, sha256: sha(resultText) });
    expect(
      await readTwice('getArtifactContent', () =>
        stack.get(`/v1/artifacts/${resultArtifactId}/content`, ada(randomUUID())),
      ),
    ).toMatchObject({ artifactId: resultArtifactId, content: resultText });

    // --- The approval leg: a run on a case task parks on a human wait, the wait is
    // resolved, the task resumes and its continuation is claimed. ---
    const opened = await stack.post('/v1/cases', { title: 'Trial approval' }, ada(randomUUID()));
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Approve the trial' },
      ada(randomUUID()),
    );
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const taskId = String(task.body['taskId']);
    const approval = await answeredTwice('acceptQuery', 202, (key) =>
      stack.post('/v1/queries', { installationId, caseId, taskId, input: { text } }, ada(key)),
    );
    const approvalRun = String(approval['runId']);
    const parked = await claimed();
    expect(parked).toMatchObject({ runId: approvalRun });
    const parkedAs = attempt(parked);
    const begun = await stack.post(
      `/v1/worker/attempts/${parked.attemptId}/executions`,
      { generation: parked.generation },
      parkedAs(randomUUID()),
    );
    expect(begun.status, JSON.stringify(begun.body)).toBe(201);
    const waiting = await answeredTwice('createWait', 201, (key) =>
      stack.post(`/v1/cases/${caseId}/waits`, { kind: 'human', taskId }, ada(key)),
    );
    expect(waiting).toMatchObject({ caseId, kind: 'human', lifecycle: 'pending' });
    const waitId = String(waiting['waitId']);
    const saved = await stack.post(
      `/v1/worker/executions/${String(begun.body['executionId'])}/checkpoints`,
      {
        generation: parked.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'trial', value: 'approval' },
          completedActions: [],
          pendingWaits: [{ waitId, kind: 'human' }],
          pendingActions: [],
        },
      },
      parkedAs(randomUUID()),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    const checkpointId = String(saved.body['checkpointId']);
    const park = await answeredTwice('parkAttempt', 200, (key) =>
      stack.post(
        `/v1/worker/attempts/${parked.attemptId}/park`,
        { generation: parked.generation, checkpointId },
        parkedAs(key),
      ),
    );
    expect(park).toMatchObject({ attemptId: parked.attemptId, checkpointId, waiting: true });
    // A run waiting for its human answer reads as one still in progress.
    expect(
      await readTwice('getRun', () => stack.get(`/v1/runs/${approvalRun}`, ada(randomUUID()))),
    ).toMatchObject({ runId: approvalRun, lifecycle: 'running' });
    const satisfied = await answeredTwice('satisfyWait', 200, (key) =>
      stack.post(`/v1/waits/${waitId}/satisfy`, {}, ada(key)),
    );
    expect(satisfied).toMatchObject({ waitId, caseId, kind: 'human', lifecycle: 'satisfied' });
    const resumed = await answeredTwice('resumeTask', 200, (key) =>
      stack.post(`/v1/tasks/${taskId}/resume`, {}, ada(key)),
    );
    expect(resumed).toMatchObject({ taskId, caseId, runId: approvalRun, checkpointId });
    const continued = await claimed();
    expect(continued).toMatchObject({
      runId: approvalRun,
      workItemId: resumed['workItemId'],
      generation: parked.generation + 1,
    });
    expect(continued.resume).toMatchObject({ checkpointId });
    const settled = await stack.post(
      `/v1/worker/attempts/${continued.attemptId}/complete`,
      { generation: continued.generation, resultSha256: sha(resultText) },
      attempt(continued)(randomUUID()),
    );
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expectOperationResponse('completeAttempt', settled.body);

    // --- A managed intake row: processing outcome and the item read back. ---
    const sourceText = JSON.stringify({ subject: 'Trial intake' });
    const source = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'application/json',
        classification: 'internal',
        sha256: sha(sourceText),
        byteLength: Buffer.byteLength(sourceText),
      },
      ada(randomUUID()),
    );
    const sourceUpload = String(source.body['uploadId']);
    await stack.putContent(
      `/v1/artifact-uploads/${sourceUpload}/content`,
      sourceText,
      ada(randomUUID()),
    );
    const sourceArtifact = await stack.post(
      `/v1/artifact-uploads/${sourceUpload}/finalize`,
      { sha256: sha(sourceText), byteLength: Buffer.byteLength(sourceText) },
      ada(randomUUID()),
    );
    expect(sourceArtifact.status, JSON.stringify(sourceArtifact.body)).toBe(200);
    const sourceArtifactId = String(sourceArtifact.body['artifactId']);
    const commitment = {
      sha256: sha(sourceText),
      byteLength: Buffer.byteLength(sourceText),
      mediaType: 'application/json',
    };
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'trial.intake',
        sourceArtifactId,
        contentSha256: sha(sourceText),
        configurationSha256: sha('trial intake configuration'),
        installationId,
        intake: {
          source: 'mailbox',
          externalEventId: 'trial-event',
          artifactId: sourceArtifactId,
          artifact: { ...commitment, classification: 'internal' },
          sourceType: 'email',
        },
        inputAttachments: [{ artifactId: sourceArtifactId, ...commitment }],
        maxAttempts: 3,
        retryDelaySeconds: 30,
      },
      ada(randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const processingId = String(admitted.body['processingId']);
    const managed = await claimed();
    expect(managed).toMatchObject({ kind: 'intake', workItemId: processingId });
    const managedAs = attempt(managed);
    const managedRun = await stack.post(
      `/v1/worker/attempts/${managed.attemptId}/executions`,
      { generation: managed.generation },
      managedAs(randomUUID()),
    );
    expect(managedRun.status, JSON.stringify(managedRun.body)).toBe(201);
    const evidence = await stack.post(
      `/v1/worker/executions/${String(managedRun.body['executionId'])}/artifacts`,
      { generation: managed.generation, mediaType: 'application/json', content: resultText },
      managedAs(randomUUID()),
    );
    expect(evidence.status, JSON.stringify(evidence.body)).toBe(201);
    const outcome = await answeredTwice('settleProcessingAttempt', 200, (key) =>
      stack.post(
        `/v1/worker/attempts/${managed.attemptId}/processing-outcome`,
        {
          generation: managed.generation,
          outcome: 'completed',
          reasonCode: 'trial',
          resultArtifactId: evidence.body['artifactId'],
        },
        managedAs(key),
      ),
    );
    const item = {
      processingId,
      runId: managed.runId,
      workItemId: processingId,
      dispatchId: processingId,
      intakeId: admitted.body['intakeId'],
      state: 'completed',
      reasonCode: 'trial',
      resultArtifactId: evidence.body['artifactId'],
    };
    expect(outcome).toMatchObject(item);
    expect(
      await readTwice('getProcessingItem', () =>
        stack.get(`/v1/processing-items/${processingId}`, ada(randomUUID())),
      ),
    ).toMatchObject(item);
  }, 300_000);
});
