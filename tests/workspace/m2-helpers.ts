import { randomUUID } from 'node:crypto';

export const EXEC_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export const MANIFEST_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
export const RESULT_SHA = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
export const EVIDENCE_SHA = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';

export function platformHeaders(key: string): Record<string, string> {
  return {
    'x-agentdb-issuer': 'agentdb.local',
    'x-agentdb-subject': 'platform-admin',
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
}

export function tenantHeaders(
  issuer: string,
  subject: string,
  tenantId: string,
  key: string,
): Record<string, string> {
  return {
    'x-agentdb-issuer': issuer,
    'x-agentdb-subject': subject,
    'x-agentdb-tenant-id': tenantId,
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
}

export function workerHeaders(
  issuer: string,
  subject: string,
  key: string,
): Record<string, string> {
  return {
    'x-agentdb-issuer': issuer,
    'x-agentdb-subject': subject,
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
}

export async function httpJson(
  base: string,
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}
