import {
  parseLookupAgentSpecializationRequest,
  parsePutAgentSpecializationRequest,
} from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;
export function dispatchSpecializationHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
  query: Query,
): Result | undefined {
  if (method === 'POST' && path === '/v1/agent-specializations')
    return command('specializations.put', parsePutAgentSpecializationRequest(body), 201);
  if (method === 'POST' && path === '/v1/agent-specializations/lookup')
    return query('specializations.lookup', parseLookupAgentSpecializationRequest(body));
  if (method === 'POST' && path === '/v1/agent-specializations/catalog')
    return query('specializations.catalog', parseLookupAgentSpecializationRequest(body));
  const version = /^\/v1\/agent-specializations\/versions\/([0-9a-f-]{36})$/.exec(path);
  if (method === 'GET' && version)
    return query('specializations.version', { specializationVersionId: version[1] });
  return undefined;
}
