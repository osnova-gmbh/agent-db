import { createHash, createHmac, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  COMPONENT_KEYS,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  loadSchemaCompatibility,
  normalizeSecuritySnapshot,
} from '../packages/db-core/dist/index.js';
import { RELEASE_MANIFEST } from '../packages/platform-runtime/dist/index.js';

export const GATES = ['trusted-edge', 'runtime-ddl-denial', 'artifact-upload'];

let seeded = false;
/** Tenant ids created by seedTenant, keyed by test subject. */
const tenants = {};

function apiBase(env = process.env) {
  const port = env.AGENTDB_API_HOST_PORT ?? '18080';
  return `http://127.0.0.1:${port}`;
}

async function expectDenied(client, sql) {
  try {
    await client.query(sql);
  } catch (error) {
    if (error?.code === '42501') return;
    throw error;
  }
  throw new Error(`unexpected success for ${sql}`);
}

async function expectStatus(url, init, allowed) {
  const response = await fetch(url, init);
  if (!allowed.includes(response.status)) {
    throw new Error(
      `expected ${allowed.join('|')} for ${init.method ?? 'GET'} ${url}, got ${response.status}`,
    );
  }
  return response;
}

async function createTenantMembership(apiBaseUrl, subject) {
  const headers = {
    authorization: 'Bearer platform-admin',
    'content-type': 'application/json',
  };
  const tenant = await fetch(`${apiBaseUrl}/v1/admin/tenants`, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      slug: `gate014-${subject}-${randomUUID().slice(0, 8)}`,
      displayName: `Gate 014 ${subject}`,
    }),
  });
  if (!tenant.ok) throw new Error(`tenant create failed: ${tenant.status}`);
  const tenantBody = await tenant.json();
  const activate = await fetch(`${apiBaseUrl}/v1/admin/tenants/${tenantBody.tenantId}/activate`, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({ expectedVersion: tenantBody.version }),
  });
  if (!activate.ok) throw new Error(`tenant activate failed: ${activate.status}`);
  const principal = await fetch(`${apiBaseUrl}/v1/admin/principals/resolve`, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      issuer: 'https://idp.example',
      subject,
      kind: 'user',
      displayName: subject,
    }),
  });
  if (!principal.ok) throw new Error(`principal resolve failed: ${principal.status}`);
  const principalBody = await principal.json();
  const membership = await fetch(`${apiBaseUrl}/v1/admin/memberships`, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      tenantId: tenantBody.tenantId,
      principalId: principalBody.principalId,
      role: 'member',
    }),
  });
  if (!membership.ok) throw new Error(`membership create failed: ${membership.status}`);
  return tenantBody.tenantId;
}

async function seedTenant(apiBaseUrl) {
  if (seeded) return;
  tenants.ada = await createTenantMembership(apiBaseUrl, 'ada');
  tenants.bev = await createTenantMembership(apiBaseUrl, 'bev');
  seeded = true;
}

function sha256Hex(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

// A single (non-map) callback secret is bound to the provider id 'default'.
const CALLBACK_PATH = '/v1/provider-callbacks/default';

// agentdb-provider-callback.v2: version, method, path and timestamp lines, then the raw body.
function createHmacHex(secret, timestamp, body) {
  const payload = Buffer.concat([
    Buffer.from(`agentdb-provider-callback.v2\nPOST\n${CALLBACK_PATH}\n${timestamp}\n`, 'utf8'),
    Buffer.from(body),
  ]);
  return createHmac('sha256', secret).update(payload).digest('hex');
}

const checks = {
  async 'trusted-edge'(env) {
    const base = apiBase(env);
    const workerSecret = env.AGENTDB_WORKER_CREDENTIAL ?? 'worker-secret';
    const callbackSecret = env.AGENTDB_PROVIDER_CALLBACK_SECRET ?? 'callback-secret';

    await expectStatus(
      `${base}/v1/data/catalog`,
      {
        headers: {
          'x-agentdb-issuer': 'https://evil.example',
          'x-agentdb-subject': 'ada',
          'x-agentdb-tenant-id': randomUUID(),
        },
      },
      [401, 403],
    );
    await expectStatus(`${base}/v1/data/catalog`, {}, [401, 403]);
    await expectStatus(
      `${base}/v1/data/catalog`,
      { headers: { authorization: 'Bearer unknown-token' } },
      [401, 403],
    );

    await expectStatus(
      `${base}/v1/admin/tenants`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer unknown-token',
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify({ slug: 'unauthorized', displayName: 'Unauthorized' }),
      },
      [401],
    );
    await seedTenant(base);

    const rulesUrl = `${base}/v1/business-rules/active`;
    const headers = { authorization: 'Bearer ada' };
    const active = await expectStatus(rulesUrl, { headers }, [200]);
    const body = await active.json();
    const etag = active.headers.get('etag');
    if (
      !etag ||
      body.etag !== etag ||
      !Array.isArray(body.rules) ||
      !Array.isArray(body.ruleSets)
    ) {
      throw new Error('invalid active business rules response');
    }
    await expectStatus(rulesUrl, { headers: { ...headers, 'if-none-match': etag } }, [304]);

    await expectStatus(
      `${base}/v1/worker/claims`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
      [401, 403],
    );
    await expectStatus(
      `${base}/v1/worker/claims`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer wrong-worker-secret',
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify({}),
      },
      [401, 403],
    );

    const fakeAttempt = randomUUID();
    await expectStatus(
      `${base}/v1/worker/attempts/${fakeAttempt}/heartbeat`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${workerSecret}`,
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify({ generation: 1 }),
      },
      [401, 403],
    );
    await expectStatus(
      `${base}/v1/worker/attempts/${fakeAttempt}/heartbeat`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${workerSecret}`,
          'x-agentdb-attempt-token': 'a'.repeat(64),
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify({ generation: 1 }),
      },
      [401, 403],
    );

    const callbackBody = JSON.stringify({
      credentialAccount: 'acct',
      operation: 'charge',
      idempotencyKey: 'cb-1',
      deliveryId: randomUUID(),
      result: 'succeeded',
    });
    await expectStatus(
      `${base}${CALLBACK_PATH}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: callbackBody,
      },
      [401, 403],
    );
    const staleTs = String(Math.floor(Date.now() / 1000) - 86_400);
    await expectStatus(
      `${base}${CALLBACK_PATH}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-agentdb-signature': createHmacHex(callbackSecret, staleTs, callbackBody),
          'x-agentdb-timestamp': staleTs,
        },
        body: callbackBody,
      },
      [401, 403],
    );
    await expectStatus(
      `${base}${CALLBACK_PATH}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-agentdb-signature': createHmacHex(callbackSecret, staleTs, callbackBody).replace(
            /a/g,
            'b',
          ),
          'x-agentdb-timestamp': String(Math.floor(Date.now() / 1000)),
        },
        body: callbackBody,
      },
      [401, 403],
    );
    const validTs = String(Math.floor(Date.now() / 1000));
    const validSig = createHmacHex(callbackSecret, validTs, callbackBody);
    const validCallback = await fetch(`${base}${CALLBACK_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-agentdb-signature': validSig,
        'x-agentdb-timestamp': validTs,
        'idempotency-key': randomUUID(),
      },
      body: callbackBody,
    });
    if (
      validCallback.status !== 404 &&
      validCallback.status !== 200 &&
      validCallback.status !== 409
    ) {
      throw new Error(`valid callback signature was not accepted (${validCallback.status})`);
    }
    const duplicate = await fetch(`${base}${CALLBACK_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-agentdb-signature': validSig,
        'x-agentdb-timestamp': validTs,
        'idempotency-key': randomUUID(),
      },
      body: callbackBody,
    });
    if (duplicate.status !== 401 && duplicate.status !== 403 && duplicate.status !== 409) {
      throw new Error(`duplicate callback was not rejected (${duplicate.status})`);
    }
  },
  async 'runtime-ddl-denial'(env) {
    const host = env.AGENTDB_PG_HOST ?? '127.0.0.1';
    const port = Number(env.POSTGRES_HOST_PORT ?? '55432');
    const database = env.POSTGRES_DB ?? 'agentdb';
    const apiCore = new pg.Client({
      host,
      port,
      database,
      user: 'agentdb_api',
      password: env.AGENTDB_PASSWORD_agentdb_api,
    });
    let compatibility;
    await apiCore.connect();
    try {
      await expectDenied(apiCore, 'CREATE TABLE core.gate014_probe(id int)');
      await expectDenied(
        apiCore,
        "INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES (gen_random_uuid(), 'x', 'x')",
      );
      compatibility = await loadSchemaCompatibility(
        apiCore,
        RELEASE_MANIFEST.core.minRequiredVersion,
      );
    } finally {
      await apiCore.end();
    }
    const healthPassword = env.AGENTDB_PASSWORD_agentdb_health ?? env.AGENTDB_ROLE_CANARY;
    if (!healthPassword) throw new Error('missing health probe credentials');
    const health = new pg.Client({
      host,
      port,
      database,
      user: 'agentdb_health',
      password: healthPassword,
    });
    await health.connect();
    try {
      const entries = [];
      for (const [name, sql] of Object.entries(SECURITY_SNAPSHOT_QUERIES)) {
        entries.push([name, (await health.query(sql)).rows]);
      }
      assertSecurityInvariants(normalizeSecuritySnapshot(Object.fromEntries(entries)));
      if (!compatibility.compatible) throw new Error('schema compatibility failed');
      if (
        JSON.stringify(Object.keys(RELEASE_MANIFEST.components)) !== JSON.stringify(COMPONENT_KEYS)
      )
        throw new Error('component surface count mismatch');
    } finally {
      await health.end();
    }
  },
  async 'artifact-upload'(env) {
    const base = apiBase(env);
    await seedTenant(base);
    const body = `${'y'.repeat(70_000)}`;
    const digest = sha256Hex(body);
    const alloc = await fetch(`${base}/v1/artifact-uploads`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ada',
        'content-type': 'application/json',
        'idempotency-key': randomUUID(),
      },
      body: JSON.stringify({
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: digest,
        byteLength: Buffer.byteLength(body),
      }),
    });
    if (!alloc.ok) throw new Error(`upload allocation failed (${alloc.status})`);
    const allocBody = await alloc.json();
    const put = await fetch(`${base}/v1/artifact-uploads/${allocBody.uploadId}/content`, {
      method: 'PUT',
      headers: { authorization: 'Bearer ada', 'content-type': 'application/octet-stream' },
      body,
    });
    if (!put.ok) throw new Error(`upload put failed (${put.status}): ${await put.text()}`);
    const fin = await fetch(`${base}/v1/artifact-uploads/${allocBody.uploadId}/finalize`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ada',
        'content-type': 'application/json',
        'idempotency-key': randomUUID(),
      },
      body: JSON.stringify({ sha256: digest, byteLength: Buffer.byteLength(body) }),
    });
    if (!fin.ok) throw new Error(`upload finalize failed (${fin.status})`);
    const finBody = await fin.json();
    const content = await fetch(`${base}/v1/artifacts/${finBody.artifactId}/content`, {
      headers: { authorization: 'Bearer ada' },
    });
    if (!content.ok) throw new Error(`artifact read failed (${content.status})`);
    const contentBody = await content.json();
    if (contentBody.content !== body) throw new Error('artifact bytes mismatch after upload flow');
    if (contentBody.sha256 !== digest) throw new Error('artifact hash mismatch');
    const cross = await fetch(`${base}/v1/artifacts/${finBody.artifactId}`, {
      headers: { authorization: 'Bearer bev' },
    });
    if (cross.status !== 404 && cross.status !== 403) {
      throw new Error(`cross-tenant read was not denied (${cross.status})`);
    }
    // Identifiers only, so a caller can read the artifact again later (for example after a restart).
    return {
      tenantId: tenants.ada,
      otherTenantId: tenants.bev,
      uploadId: allocBody.uploadId,
      artifactId: finBody.artifactId,
      sha256: digest,
      byteLength: Buffer.byteLength(body),
    };
  },
};

export async function main(env = process.env) {
  seeded = false;
  delete tenants.ada;
  delete tenants.bev;
  const results = [];
  for (const id of GATES) {
    try {
      const evidence = await checks[id](env);
      results.push({ gate: id, status: 'PASS', ...(evidence ? { evidence } : {}) });
    } catch (error) {
      results.push({
        gate: id,
        status: 'FAIL',
        diagnostic: error instanceof Error ? error.message : String(error),
      });
    }
    process.stdout.write(`${JSON.stringify(results.at(-1))}\n`);
  }
  const passed = results.filter((row) => row.status === 'PASS').length;
  process.stdout.write(
    `${JSON.stringify({ type: 'summary', passed, total: GATES.length, summary: `${passed}/${GATES.length} passed` })}\n`,
  );
  if (passed !== GATES.length) process.exitCode = 1;
  return results;
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) await main();
