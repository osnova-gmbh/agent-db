import { parseRegistrationReadbackRequest } from '@agentdb/contracts';
import { dispatchCapabilityGrantsHttp } from './routes-capability-grants.js';
import {
  parseAcceptQueryRequest,
  parseActivateTenantRequest,
  parseCancelRunRequest,
  parseClaimWorkRequest,
  parseCompleteAttemptRequest,
  parseCreateDefinitionRequest,
  parseCreateDeploymentRequest,
  parseCreateInstallationRequest,
  parseCohortTransitionRequest,
  parseCreateMembershipRequest,
  parseCreatePoolRequest,
  parseCreatePoolWorkerRequest,
  parseCreatePublisherRequest,
  parseCreateTenantRequest,
  parseCreateVersionRequest,
  parseEvidenceRequest,
  parseFinishExecutionRequest,
  parseGrantRunAccessRequest,
  parseParkAttemptRequest,
  parseResolvePrincipalRequest,
  parseWorkerAttemptRequest,
  parseFailAttemptRequest,
  type RequestIdentity,
} from '@agentdb/contracts';
import type { ApiRequestScope } from '@agentdb/application';
import { HttpCommandError } from './errors.js';
import { dispatchM3Http } from './routes-m3.js';
import { dispatchM4Http } from './routes-m4.js';
import { dispatchM5Http } from './routes-m5.js';
import { dispatchWave1Http } from './routes-wave1.js';
import { dispatchWave2Http, type Wave2Response } from './routes-wave2.js';
import { dispatchProcessingHttp } from './routes-processing.js';
import { dispatchHumanDecisionHttp } from './routes-human-decisions.js';
import { dispatchSpecializationHttp } from './specialization-routes.js';
import { dispatchProcessingEventsHttp } from './routes-processing-events.js';
import { dispatchRuntimeAuditHttp } from './routes-runtime-audit.js';
import { dispatchGovernanceHttp } from './routes-governance.js';
import { dispatchQueueCleanupHttp } from './queue-cleanup-routes.js';
import { dispatchGovernanceCoverageHttp } from './governance-coverage-routes.js';
import { dispatchUniversalPolicyHttp } from './routes-universal-policy.js';
import { dispatchModuleHttp } from './module-routes.js';
import { dispatchQueueHttp } from './routes-queue.js';
import { dispatchModelSpendHttp } from './routes-model-spend.js';

const UUID = '[0-9a-f-]{36}';

function listQueryInput(listQuery?: {
  limit?: number;
  after?: string;
  purpose?: string;
}): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  if (listQuery?.limit !== undefined) input['limit'] = listQuery.limit;
  if (listQuery?.after !== undefined) input['after'] = listQuery.after;
  if (listQuery?.purpose !== undefined) input['purpose'] = listQuery.purpose;
  return input;
}

export async function dispatchHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  body: unknown,
  scope: ApiRequestScope,
  listQuery?: {
    limit?: number;
    after?: string;
    edgeLimit?: number;
    edgeAfter?: string;
    purpose?: string;
  },
  rawQuery?: Readonly<Record<string, string>>,
  ifNoneMatch?: string,
): Promise<Wave2Response> {
  const command = async (name: string, input: object, status: number, keyFallback?: string) => {
    const key = idempotencyKey ?? keyFallback;
    if (!key) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
    return {
      status,
      body: await scope.commands.execute({ name, input: { ...input, idempotencyKey: key } }),
    };
  };
  const query = async (name: string, input: Record<string, unknown>) => ({
    status: 200,
    body: await scope.queries.execute({ name, input }),
  });

  if (method === 'POST' && path === '/v1/admin/registration/readback') {
    return query('admin.registration.readback', { ...parseRegistrationReadbackRequest(body) });
  }

  const capabilityGrants = await dispatchCapabilityGrantsHttp(
    method,
    path,
    body,
    scope,
    idempotencyKey,
    listQuery,
  );
  if (capabilityGrants) return capabilityGrants;

  if (method === 'POST' && path === '/v1/admin/tenants') {
    return command('admin.tenants.create', parseCreateTenantRequest(body), 201);
  }
  const activate = new RegExp(`^/v1/admin/tenants/(${UUID})/(activate|suspend)$`).exec(path);
  if (method === 'POST' && activate) {
    const input = parseActivateTenantRequest(body);
    const name = activate[2] === 'suspend' ? 'admin.tenants.suspend' : 'admin.tenants.activate';
    return command(name, { tenantId: activate[1], expectedVersion: input.expectedVersion }, 200);
  }
  const purge = new RegExp(`^/v1/admin/tenants/(${UUID})/purge$`).exec(path);
  if (method === 'POST' && purge) {
    const input = parseActivateTenantRequest(body);
    return command(
      'admin.tenants.purge',
      { tenantId: purge[1], expectedVersion: input.expectedVersion },
      202,
    );
  }
  if (method === 'GET' && purge) {
    return query('admin.tenants.purge_status', { tenantId: purge[1] });
  }
  if (method === 'POST' && path === '/v1/admin/principals/resolve') {
    return command('admin.principals.resolve', parseResolvePrincipalRequest(body), 200);
  }
  if (method === 'POST' && path === '/v1/admin/memberships') {
    return command('admin.memberships.create', parseCreateMembershipRequest(body), 201);
  }
  if (method === 'POST' && path === '/v1/admin/publishers') {
    return command('admin.publishers.create', parseCreatePublisherRequest(body), 201);
  }
  if (method === 'POST' && path === '/v1/admin/agent-definitions') {
    return command('admin.definitions.create', parseCreateDefinitionRequest(body), 201);
  }
  const versions = new RegExp(`^/v1/admin/agent-definitions/(${UUID})/versions$`).exec(path);
  if (method === 'POST' && versions) {
    return command(
      'admin.versions.create',
      { definitionId: versions[1], ...parseCreateVersionRequest(body) },
      201,
    );
  }
  if (method === 'POST' && path === '/v1/admin/installations') {
    return command('admin.installations.create', parseCreateInstallationRequest(body), 201);
  }
  const cohort = new RegExp(`^/v1/admin/installations/(${UUID})/(retain|retire)$`).exec(path);
  if (method === 'POST' && cohort) {
    return command(
      `admin.cohorts.${cohort[2]}`,
      { installationId: cohort[1], ...parseCohortTransitionRequest(body) },
      200,
    );
  }
  if (method === 'POST' && path === '/v1/admin/pools') {
    return command('admin.pools.create', parseCreatePoolRequest(body), 201);
  }
  const workers = new RegExp(`^/v1/admin/pools/(${UUID})/workers$`).exec(path);
  if (method === 'POST' && workers) {
    return command(
      'admin.pool_workers.create',
      { poolId: workers[1], ...parseCreatePoolWorkerRequest(body) },
      201,
    );
  }
  if (method === 'POST' && path === '/v1/admin/deployments') {
    return command('admin.deployments.create', parseCreateDeploymentRequest(body), 201);
  }
  if (method === 'POST' && path === '/v1/queries') {
    const parsed = parseAcceptQueryRequest(body);
    return command(
      'queries.accept',
      {
        installationId: parsed.installationId,
        caseId: parsed.caseId,
        taskId: parsed.taskId,
        inputSha256: parsed.input?.sha256,
        inputText: parsed.input?.text,
        inputAttachments: parsed.inputAttachments,
        ...(parsed.modelSpend ? { modelSpend: parsed.modelSpend } : {}),
      },
      202,
    );
  }
  const run = new RegExp(`^/v1/runs/(${UUID})$`).exec(path);
  if (method === 'GET' && run) return query('runs.get', { runId: run[1] });
  const events = new RegExp(`^/v1/runs/(${UUID})/events$`).exec(path);
  if (method === 'GET' && events) {
    return query('runs.events', { runId: events[1], ...listQueryInput(listQuery) });
  }
  const result = new RegExp(`^/v1/runs/(${UUID})/result$`).exec(path);
  if (method === 'GET' && result) return query('runs.result', { runId: result[1] });
  if (method === 'GET' && path === '/v1/tenant/timeline') {
    return query('tenant.timeline', listQueryInput(listQuery));
  }
  const executionTimeline = new RegExp(`^/v1/executions/(${UUID})/timeline$`).exec(path);
  if (method === 'GET' && executionTimeline) {
    return query('executions.timeline', {
      executionId: executionTimeline[1],
      ...listQueryInput(listQuery),
    });
  }
  const objectTimeline = new RegExp(`^/v1/objects/(${UUID})/timeline$`).exec(path);
  if (method === 'GET' && objectTimeline) {
    return query('objects.timeline', {
      objectId: objectTimeline[1],
      ...listQueryInput(listQuery),
    });
  }
  const cancel = new RegExp(`^/v1/runs/(${UUID})/cancel$`).exec(path);
  if (method === 'POST' && cancel) {
    return command('runs.cancel', { runId: cancel[1], ...parseCancelRunRequest(body) }, 200);
  }
  const grants = new RegExp(`^/v1/runs/(${UUID})/grants$`).exec(path);
  if (method === 'POST' && grants) {
    return command(
      'runs.grants.create',
      { runId: grants[1], ...parseGrantRunAccessRequest(body) },
      201,
    );
  }
  const revoke = new RegExp(`^/v1/runs/(${UUID})/grants/(${UUID})/revoke$`).exec(path);
  if (method === 'POST' && revoke) {
    return command('runs.grants.revoke', { runId: revoke[1], grantId: revoke[2] }, 200);
  }
  if (method === 'POST' && path === '/v1/worker/claims') {
    return command('worker.claims', parseClaimWorkRequest(body), 201);
  }
  const claimArtifact = new RegExp(
    `^/v1/worker/attempts/(${UUID})/artifacts/(${UUID})(?:/content|/bytes)?$`,
  ).exec(path);
  const workerActionGet = new RegExp(`^/v1/worker/attempts/(${UUID})/actions/(${UUID})$`).exec(
    path,
  );
  if (method === 'GET' && workerActionGet)
    return query('worker.actions.get', {
      attemptId: workerActionGet[1],
      actionId: workerActionGet[2],
      attemptToken: identity.attemptToken,
    });
  const workerActionLookup = new RegExp(`^/v1/worker/attempts/(${UUID})/actions/lookup$`).exec(
    path,
  );
  if (method === 'POST' && workerActionLookup) {
    const record = body as Record<string, unknown>;
    for (const key of ['provider', 'credentialAccount', 'operation', 'idempotencyKey']) {
      if (typeof record?.[key] !== 'string' || !record[key] || record[key].length > 256)
        throw new HttpCommandError('validation_failed', key);
    }
    return query('worker.actions.get', {
      attemptId: workerActionLookup[1],
      attemptToken: identity.attemptToken,
      provider: record['provider'],
      credentialAccount: record['credentialAccount'],
      operation: record['operation'],
      idempotencyKey: record['idempotencyKey'],
    });
  }
  if (method === 'GET' && claimArtifact) {
    return query('worker.artifacts.get', {
      attemptId: claimArtifact[1],
      artifactId: claimArtifact[2],
      attemptToken: identity.attemptToken,
    });
  }
  const attempt = new RegExp(`^/v1/worker/attempts/(${UUID})/(heartbeat|park|complete|fail)$`).exec(
    path,
  );
  if (method === 'POST' && attempt) {
    const action = attempt[2];
    if (action === 'complete') {
      return command(
        'worker.complete',
        { attemptId: attempt[1], ...parseCompleteAttemptRequest(body) },
        200,
      );
    }
    if (action === 'park') {
      return command(
        'worker.park',
        { attemptId: attempt[1], ...parseParkAttemptRequest(body) },
        200,
      );
    }
    const parsed =
      action === 'fail' ? parseFailAttemptRequest(body) : parseWorkerAttemptRequest(body);
    const name = action === 'heartbeat' ? 'worker.heartbeat' : 'worker.fail';
    return command(name, { attemptId: attempt[1], ...parsed }, 200);
  }
  const execStart = new RegExp(`^/v1/worker/attempts/(${UUID})/executions$`).exec(path);
  if (method === 'POST' && execStart) {
    return command(
      'worker.executions.start',
      { attemptId: execStart[1], ...parseWorkerAttemptRequest(body) },
      201,
    );
  }
  const evidence = new RegExp(`^/v1/worker/executions/(${UUID})/evidence$`).exec(path);
  if (method === 'POST' && evidence) {
    return command(
      'worker.evidence',
      { executionId: evidence[1], ...parseEvidenceRequest(body) },
      200,
    );
  }
  const finish = new RegExp(`^/v1/worker/executions/(${UUID})/finish$`).exec(path);
  if (method === 'POST' && finish) {
    return command(
      'worker.executions.finish',
      { executionId: finish[1], ...parseFinishExecutionRequest(body) },
      200,
    );
  }
  const module = await dispatchModuleHttp(
    method,
    path,
    body,
    identity,
    command,
    query,
    listQuery as Record<string, unknown> | undefined,
  );
  if (module !== undefined) return module;
  const universalPolicy = await dispatchUniversalPolicyHttp(method, path, body, command);
  if (universalPolicy !== undefined) return universalPolicy;
  const specialization = await dispatchSpecializationHttp(method, path, body, command, query);
  const cleanup =
    dispatchQueueCleanupHttp(method, path, body, identity, command, query, rawQuery) ??
    dispatchGovernanceCoverageHttp(method, path, identity, query, rawQuery);
  if (cleanup !== undefined) return cleanup;
  const governance = await dispatchGovernanceHttp(method, path, body, command, query);
  if (governance !== undefined) return governance;
  const modelSpend = dispatchModelSpendHttp(method, path, body, identity, command);
  if (modelSpend !== undefined) return modelSpend;
  if (specialization !== undefined) return specialization;
  const stageEvents = await dispatchProcessingEventsHttp(
    method,
    path,
    body,
    command,
    identity.attemptToken,
  );
  if (stageEvents !== undefined) return stageEvents;
  const runtimeAudit = await dispatchRuntimeAuditHttp(method, path, body, identity, command);
  if (runtimeAudit !== undefined) return runtimeAudit;
  const wave2 = dispatchWave2Http(
    method,
    path,
    body,
    identity,
    idempotencyKey,
    command,
    query,
    rawQuery,
    ifNoneMatch,
  );
  if (wave2) return wave2;
  const wave1 = dispatchWave1Http(method, path, body, identity, command, query, rawQuery);
  if (wave1) return wave1;
  const processing = await dispatchProcessingHttp(method, path, body, command, query);
  if (processing) return processing;
  const humanDecision = await dispatchHumanDecisionHttp(method, path, body, command);
  if (humanDecision) return humanDecision;
  const queue = await dispatchQueueHttp(method, path, command, query, listQueryInput(listQuery));
  if (queue) return queue;
  const m3 = await dispatchM3Http(method, path, idempotencyKey, body, command, query, listQuery);
  if (m3) return m3;
  const m4 = await dispatchM4Http(method, path, idempotencyKey, body, command, query);
  if (m4) return m4;
  const m5 = await dispatchM5Http(method, path, body, command, query, listQuery);
  if (m5) return m5;
  throw new HttpCommandError('route_not_found', path);
}
