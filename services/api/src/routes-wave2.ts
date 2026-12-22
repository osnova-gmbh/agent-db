import {
  GOVERNANCE_HOOKS,
  parseApplyTenantModuleRequest,
  parseAttemptBusinessRulesQuery,
  parseBusinessRuleActiveQuery,
  parseBusinessRuleBindRequest,
  parseBusinessRuleDecisionRequest,
  parseBusinessRuleEvaluateRequest,
  parseBusinessRulePublishRequest,
  parseGovernanceDecisionRequest,
  parseGovernanceHookRequest,
  parseInstallationSuccessorRequest,
  parsePublishModelPriceRequest,
  parseTenantIdParam,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number, keyFallback?: string) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;

const ID = '[0-9a-f-]{36}';
const HOOKS = GOVERNANCE_HOOKS.join('|');

export interface Wave2Response {
  readonly status: number;
  readonly body: unknown;
  /** Extra response headers (strong `ETag` for `GET /v1/business-rules/active`). */
  readonly headers?: Readonly<Record<string, string>>;
}

function requireTenantScope(identity: RequestIdentity): void {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
}

/**
 * The governance hooks and decisions admit a tenant client or a worker inside a verified
 * attempt (auth class `clientOrAttempt`). The attempt caller's tenant is the attempt's; its
 * credentials travel to the command, which verifies the attempt again in the transaction and
 * binds the call to the attempt's run.
 */
function governanceCaller(identity: RequestIdentity): Record<string, unknown> {
  if (
    identity.scope === 'worker' &&
    identity.tenantId &&
    identity.attemptId &&
    identity.attemptToken
  ) {
    return {
      attempt: {
        attemptId: identity.attemptId,
        attemptToken: identity.attemptToken,
        workerPrincipalId: identity.principalId,
      },
    };
  }
  requireTenantScope(identity);
  return {};
}

/** Query-string values are strings; `ifNoneMatch` is injected from the `If-None-Match` header. */
function activeQueryRecord(
  raw: Readonly<Record<string, string>> | undefined,
  ifNoneMatch: string | undefined,
): Record<string, unknown> {
  const record: Record<string, unknown> = { ...(raw ?? {}) };
  delete record['ifNoneMatch'];
  if (ifNoneMatch !== undefined) record['ifNoneMatch'] = ifNoneMatch;
  return record;
}

/**
 * Wave 2 routes: module control plane, model prices, installation successor, six lifecycle
 * governance hooks, governance decisions and the typed business rules engine.
 */
export function dispatchWave2Http(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  command: Command,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
  ifNoneMatch?: string,
): Promise<Wave2Response> | undefined {
  if (method === 'POST') {
    const apply = new RegExp(`^/v1/admin/tenants/(${ID})/modules/apply$`).exec(path);
    if (apply) {
      return command(
        'admin.modules.apply',
        {
          ...parseApplyTenantModuleRequest(body),
          tenantId: parseTenantIdParam(apply[1]),
          actorPrincipalId: identity.principalId,
          ...(idempotencyKey ? { requestId: idempotencyKey } : {}),
        },
        200,
      );
    }
    if (path === '/v1/admin/model-prices') {
      return command('admin.model-prices.publish', parsePublishModelPriceRequest(body), 201);
    }
    const successor = new RegExp(`^/v1/admin/installations/(${ID})/successor$`).exec(path);
    if (successor) {
      return command(
        'admin.installations.successor',
        parseInstallationSuccessorRequest(successor[1], body),
        201,
      );
    }
    const hook = new RegExp(`^/v1/governance/hooks/(${HOOKS})$`).exec(path);
    if (hook) {
      const caller = governanceCaller(identity);
      const parsed = parseGovernanceHookRequest(hook[1], body);
      return command(
        `governance.hook.${parsed.hook}`,
        { ...parsed.request, ...caller },
        200,
        parsed.request.requestId,
      );
    }
    if (path === '/v1/governance/decisions') {
      const caller = governanceCaller(identity);
      const request = parseGovernanceDecisionRequest(body);
      return command(
        'governance.decision.record',
        { ...request, ...caller },
        200,
        request.decisionId ?? request.requestId,
      );
    }
    if (path === '/v1/business-rules/publish') {
      requireTenantScope(identity);
      return command('businessRules.publish', parseBusinessRulePublishRequest(body), 201);
    }
    if (path === '/v1/business-rules/bind') {
      requireTenantScope(identity);
      return command('businessRules.bind', parseBusinessRuleBindRequest(body), 200);
    }
    // Four-eyes: the checker approves or rejects a pending version or binding. The database
    // checks governance.approve and that the checker is not the change's maker.
    if (path === '/v1/business-rules/approve' || path === '/v1/business-rules/reject') {
      requireTenantScope(identity);
      return command(
        path.endsWith('/approve') ? 'businessRules.approve' : 'businessRules.reject',
        parseBusinessRuleDecisionRequest(body),
        200,
      );
    }
    if (path === '/v1/business-rules/evaluate') {
      requireTenantScope(identity);
      const request = parseBusinessRuleEvaluateRequest(body);
      return command('businessRules.evaluate', request, 200, request.requestId);
    }
  }
  if (method === 'GET') {
    const modules = new RegExp(`^/v1/admin/tenants/(${ID})/modules$`).exec(path);
    if (modules) return query('admin.modules.list', { tenantId: parseTenantIdParam(modules[1]) });
    const attemptRules = new RegExp(`^/v1/worker/attempts/(${ID})/business-rules$`).exec(path);
    if (attemptRules) {
      // The agent-facing read handle: tenant, installation and run all come from the attempt.
      if (
        identity.scope !== 'worker' ||
        !identity.tenantId ||
        !identity.attemptToken ||
        (identity.attemptId !== undefined && identity.attemptId !== attemptRules[1])
      )
        throw new HttpCommandError('authentication_required', 'attempt credential');
      return attemptBusinessRules(query, {
        ...parseAttemptBusinessRulesQuery(activeQueryRecord(rawQuery, undefined)),
        ...(ifNoneMatch !== undefined ? { ifNoneMatch } : {}),
        attempt: {
          attemptId: attemptRules[1],
          attemptToken: identity.attemptToken,
          workerPrincipalId: identity.principalId,
        },
      });
    }
    if (path === '/v1/business-rules/active') {
      requireTenantScope(identity);
      return activeRules(
        query,
        parseBusinessRuleActiveQuery(activeQueryRecord(rawQuery, ifNoneMatch)),
      );
    }
  }
  return undefined;
}

async function activeRules(
  query: Query,
  parsed: ReturnType<typeof parseBusinessRuleActiveQuery>,
): Promise<Wave2Response> {
  const result = (await query('businessRules.active', { ...parsed })).body as {
    notModified: boolean;
    etag: string;
    rules?: unknown;
    ruleSets?: unknown;
  };
  const headers = { etag: result.etag, 'cache-control': 'private, no-cache' };
  if (result.notModified) return { status: 304, body: undefined, headers };
  return {
    status: 200,
    body: { etag: result.etag, rules: result.rules, ruleSets: result.ruleSets },
    headers,
  };
}

async function attemptBusinessRules(
  query: Query,
  input: Record<string, unknown>,
): Promise<Wave2Response> {
  const result = (await query('businessRules.attempt', input)).body as {
    notModified: boolean;
    etag: string;
    attemptId: string;
    runId: string;
    rules?: unknown;
    ruleSets?: unknown;
  };
  const headers = { etag: result.etag, 'cache-control': 'private, no-cache' };
  if (result.notModified) return { status: 304, body: undefined, headers };
  return {
    status: 200,
    body: {
      attemptId: result.attemptId,
      runId: result.runId,
      etag: result.etag,
      rules: result.rules,
      ruleSets: result.ruleSets,
    },
    headers,
  };
}
