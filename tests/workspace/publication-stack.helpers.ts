import { createHmac, randomUUID } from 'node:crypto';

export const EXEC_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export const MANIFEST_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
export const RESULT_SHA = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
export const EVIDENCE_SHA = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';

export function platformHeaders(key: string): Record<string, string> {
  return {
    authorization: 'Bearer platform-admin',
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
}

export function tenantHeaders(
  _issuer: string,
  subject: string,
  _tenantId: string,
  key: string,
): Record<string, string> {
  return {
    authorization: `Bearer ${subject}`,
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
}

export function workerHeaders(
  _issuer: string,
  subject: string,
  key: string,
  attemptToken?: string,
): Record<string, string> {
  const credential = subject === 'worker-2' ? 'worker-secret-2' : 'worker-secret';
  const headers: Record<string, string> = {
    authorization: `Bearer ${credential}`,
    'x-agentdb-correlation-id': randomUUID(),
    'idempotency-key': key,
  };
  if (attemptToken) {
    headers['x-agentdb-attempt-token'] = attemptToken;
  }
  return headers;
}

export function attemptWorkerHeaders(
  attemptToken: string,
  key: string,
  subject = 'worker-1',
): Record<string, string> {
  return workerHeaders('', subject, key, attemptToken);
}

/** Signs POST /v1/provider-callbacks/{provider} with the v2 canonical string. */
export function providerCallbackHeaders(
  body: unknown,
  key: string,
  provider = 'payments',
): Record<string, string> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = Buffer.concat([
    Buffer.from(
      `agentdb-provider-callback.v2\nPOST\n/v1/provider-callbacks/${provider}\n${timestamp}\n`,
      'utf8',
    ),
    Buffer.from(JSON.stringify(body), 'utf8'),
  ]);
  const signature = createHmac(
    'sha256',
    process.env['AGENTDB_PROVIDER_CALLBACK_SECRET'] ?? 'callback-secret',
  )
    .update(payload)
    .digest('hex');
  return {
    'x-agentdb-signature': signature,
    'x-agentdb-timestamp': timestamp,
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
    ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    body: response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>),
  };
}

export async function httpPutContent(
  base: string,
  path: string,
  body: string | Buffer,
  headers: Record<string, string>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${base}${path}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/octet-stream', ...headers },
    body,
  });
  let parsed: Record<string, unknown> = {};
  const text = await response.text();
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { raw: text };
    }
  }
  return { status: response.status, body: parsed };
}
