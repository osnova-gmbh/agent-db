import type { RequestIdentity } from '@agentdb/contracts';
import { assertStorableJsonText } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import { parseDecimalLimit } from './query-params.js';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;
const KEY = '[a-z][a-z0-9._-]{1,95}';
const UUID = '[0-9a-f-]{36}';
function bodyRecord(body: unknown): Record<string, unknown> {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    JSON.stringify(body).length > 262144
  )
    throw new HttpCommandError('validation_failed', 'module request');
  return body as Record<string, unknown>;
}
export function dispatchModuleHttp(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
  query: Query,
  listInput: Record<string, unknown> = {},
): Result | undefined {
  if (method === 'GET' && path === '/v1/data/catalog') return query('module.catalog', {});
  if (method === 'GET' && path === '/v1/worker/module-readiness')
    return query('module.readiness', listInput);
  const snapshot = new RegExp(`^/v1/worker/attempts/(${UUID})/module-dependencies$`).exec(path);
  if (method === 'GET' && snapshot)
    return query('module.dependencies', {
      attemptId: snapshot[1],
      attemptToken: identity.attemptToken,
    });
  const worker = new RegExp(
    `^/v1/worker/attempts/(${UUID})/modules/(${KEY})/(commands|queries)/(${KEY})$`,
  ).exec(path);
  if (method === 'POST' && worker) {
    const envelope = bodyRecord(body);
    if (
      Object.keys(envelope).some(
        (k) =>
          ![
            'generation',
            'executionId',
            'moduleVersion',
            'artifactSha256',
            'exportVersion',
            'contractId',
            'input',
            'workerRequestId',
          ].includes(k),
      )
    )
      throw new HttpCommandError('validation_failed', 'module envelope fields');
    const p = {
      ...envelope,
      attemptId: worker[1],
      moduleKey: worker[2],
      exportKey: worker[4],
      kind: worker[3] === 'commands' ? 'command' : 'query',
      attemptToken: identity.attemptToken,
    };
    return worker[3] === 'commands' ? command('module.command', p, 200) : query('module.query', p);
  }
  const tenant = new RegExp(`^/v1/tenants/(${UUID})/modules/(${KEY})/queries/(${KEY})$`).exec(path);
  if (method === 'POST' && tenant) {
    if (tenant[1] !== identity.tenantId) throw new HttpCommandError('not_found', 'tenant');
    return query('module.query', {
      ...bodyRecord(body),
      moduleKey: tenant[2],
      exportKey: tenant[3],
      kind: 'query',
    });
  }
  const resource = new RegExp(`^/v1/data/(${KEY})(?:/(${UUID})(?:/actions/(${KEY}))?)?$`).exec(
    path,
  );
  if (resource) {
    if (method === 'GET' && !resource[3])
      return query('module.resource', {
        resourceKey: resource[1],
        operation: resource[2] ? 'get' : 'list',
        ...(resource[2] ? { objectId: resource[2] } : {}),
        input: listInput,
      });
    if (method === 'POST' && (!resource[2] || resource[3]))
      return command(
        'module.resource',
        {
          resourceKey: resource[1],
          operation: resource[3] ? 'action' : 'create',
          ...(resource[2] ? { objectId: resource[2], actionKey: resource[3] } : {}),
          input: bodyRecord(body),
        },
        resource[3] ? 200 : 201,
      );
  }
  return undefined;
}
export function parseModuleQuery(url: URL): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  for (const [key, value] of url.searchParams) {
    if (
      Object.hasOwn(p, key) ||
      !['limit', 'after', 'select', 'filters', 'sort', 'installationId'].includes(key) ||
      value.length > 8192
    )
      throw new HttpCommandError('validation_failed', 'module query');
    try {
      p[key] = ['select', 'filters', 'sort'].includes(key)
        ? JSON.parse(value)
        : key === 'limit'
          ? parseDecimalLimit(value, Number.MAX_SAFE_INTEGER, 'module query')
          : value;
      // JSON escapes can spell U+0000 or a lone surrogate the raw query text did not hold.
      assertStorableJsonText(p[key]);
    } catch {
      throw new HttpCommandError('validation_failed', 'module query');
    }
  }
  return p;
}
