import type { RequestIdentity } from '@agentdb/contracts';

export const SDK_SURFACE = '1/0.1.0' as const;
export const SDK_PACKAGE_VERSION = '0.1.0' as const;

function replacePath(template: string, pathIds: Record<string, string>): string {
  return template.replace(/\{([a-zA-Z]+)\}/g, (_, key: string) => {
    const value = pathIds[key];
    if (!value) throw new Error('validation_failed');
    return value;
  });
}

export class AgentDbClient {
  constructor(private readonly options: { baseUrl: string }) {}

  async request(
    method: string,
    path: string,
    input: unknown,
    headers: Record<string, string>,
  ): Promise<unknown> {
    try {
      const init: RequestInit = {
        method,
        headers: { 'content-type': 'application/json', ...headers },
      };
      if (method !== 'GET') init.body = JSON.stringify(input ?? {});
      const response = await fetch(`${this.options.baseUrl}${path}`, init);
      return await response.json();
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'request failed');
    }
  }

  async requestByIdentity(
    identity: RequestIdentity,
    operation: string,
    input: unknown,
  ): Promise<unknown> {
    return this.request('POST', `/operations/${operation}`, input, {
      'x-agentdb-request-id': identity.requestId,
      'x-agentdb-correlation-id': identity.correlationId,
    });
  }

  async createTenant(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/tenants', input, headers);
  }
  async activateTenant(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/admin/tenants/{tenantId}/activate', pathIds), input, headers);
  }
  async suspendTenant(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/admin/tenants/{tenantId}/suspend', pathIds), input, headers);
  }
  async resolvePrincipal(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/principals/resolve', input, headers);
  }
  async createMembership(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/memberships', input, headers);
  }
  async createPublisher(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/publishers', input, headers);
  }
  async createDefinition(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/agent-definitions', input, headers);
  }
  async createVersion(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/admin/agent-definitions/{definitionId}/versions', pathIds), input, headers);
  }
  async createInstallation(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/installations', input, headers);
  }
  async createPool(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/pools', input, headers);
  }
  async createPoolWorker(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/admin/pools/{poolId}/workers', pathIds), input, headers);
  }
  async createDeployment(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/deployments', input, headers);
  }
  async acceptQuery(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/queries', input, headers);
  }
  async getRun(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/runs/{runId}', pathIds), {}, headers);
  }
  async getRunEvents(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/runs/{runId}/events', pathIds), {}, headers);
  }
  async getRunResult(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/runs/{runId}/result', pathIds), {}, headers);
  }
  async cancelRun(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/runs/{runId}/cancel', pathIds), input, headers);
  }
  async grantRunAccess(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/runs/{runId}/grants', pathIds), input, headers);
  }
  async revokeRunGrant(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/runs/{runId}/grants/{grantId}/revoke', pathIds), {}, headers);
  }
  async claimWork(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/worker/claims', input, headers);
  }
  async heartbeatAttempt(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/attempts/{attemptId}/heartbeat', pathIds), input, headers);
  }
  async parkAttempt(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/attempts/{attemptId}/park', pathIds), input, headers);
  }
  async completeAttempt(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/attempts/{attemptId}/complete', pathIds), input, headers);
  }
  async failAttempt(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/attempts/{attemptId}/fail', pathIds), input, headers);
  }
  async startExecution(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/attempts/{attemptId}/executions', pathIds), input, headers);
  }
  async recordEvidence(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/executions/{executionId}/evidence', pathIds), input, headers);
  }
  async finishExecution(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/executions/{executionId}/finish', pathIds), input, headers);
  }
  async createCase(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/cases', input, headers);
  }
  async getCase(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/cases/{caseId}', pathIds), {}, headers);
  }
  async getCaseTimeline(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/cases/{caseId}/timeline', pathIds), {}, headers);
  }
  async transitionCase(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/transitions', pathIds), input, headers);
  }
  async completeCase(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/complete', pathIds), input, headers);
  }
  async cancelCase(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/cancel', pathIds), input, headers);
  }
  async reopenCase(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/reopen', pathIds), input, headers);
  }
  async mutateParticipant(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/participants', pathIds), input, headers);
  }
  async createTask(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/tasks', pathIds), input, headers);
  }
  async transitionTask(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/tasks/{taskId}/transitions', pathIds), input, headers);
  }
  async assignTask(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/tasks/{taskId}/assignments', pathIds), input, headers);
  }
  async addTaskDependency(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/tasks/{taskId}/dependencies', pathIds), input, headers);
  }
  async createWait(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/waits', pathIds), input, headers);
  }
  async satisfyWait(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/waits/{waitId}/satisfy', pathIds), input, headers);
  }
  async cancelWait(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/waits/{waitId}/cancel', pathIds), input, headers);
  }
  async requestAttention(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/cases/{caseId}/attention', pathIds), input, headers);
  }
  async resolveAttention(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/attention/{attentionId}/resolve', pathIds), input, headers);
  }
  async allocateArtifactUpload(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/artifact-uploads', input, headers);
  }
  async finalizeArtifactUpload(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/artifact-uploads/{uploadId}/finalize', pathIds), input, headers);
  }
  async getArtifact(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/artifacts/{artifactId}', pathIds), {}, headers);
  }
  async getArtifactContent(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/artifacts/{artifactId}/content', pathIds), {}, headers);
  }
  async createContextItem(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/context-items', input, headers);
  }
  async createContextManifest(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/context-manifests', input, headers);
  }
  async compileContextManifest(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/context-manifests/{manifestId}/compile', pathIds), {}, headers);
  }
  async prepareAction(input: unknown, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/actions', input, headers);
  }
  async getAction(pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('GET', replacePath('/v1/actions/{actionId}', pathIds), {}, headers);
  }
  async approveAction(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/actions/{actionId}/approve', pathIds), input, headers);
  }
  async rejectAction(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/actions/{actionId}/reject', pathIds), input, headers);
  }
  async cancelAction(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/actions/{actionId}/cancel', pathIds), input, headers);
  }
  async requestActionReconciliation(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/actions/{actionId}/request-reconciliation', pathIds), input, headers);
  }
  async compensateAction(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/actions/{actionId}/compensate', pathIds), input, headers);
  }
  async providerCallback(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/provider-callbacks/{provider}', pathIds), input, headers);
  }
  async workerPrepareAction(input: unknown, pathIds: Record<string, string>, headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', replacePath('/v1/worker/executions/{executionId}/actions', pathIds), input, headers);
  }
  async unfreezeRecovery(headers: Record<string, string>): Promise<unknown> {
    return this.request('POST', '/v1/admin/recovery/unfreeze', {}, headers);
  }
}

export type { RequestIdentity };
