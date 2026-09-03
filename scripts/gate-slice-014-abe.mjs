import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  COMPONENT_KEYS,
  evaluateComponentCompatibility,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  normalizeSecuritySnapshot,
} from '../packages/db-core/dist/index.js';
import { RELEASE_MANIFEST } from '../packages/platform-runtime/dist/index.js';

export const GATES = ['trusted-edge', 'runtime-ddl-denial', 'artifact-upload'];

let seeded = false;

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
}

async function seedTenant(apiBaseUrl) {
  if (seeded) return;
  await createTenantMembership(apiBaseUrl, 'ada');
  await createTenantMembership(apiBaseUrl, 'bev');
  seeded = true;
}

function sha256Hex(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

const checks = {
  async 'trusted-edge'(env) {
    const base = apiBase(env);
    const forged = await fetch(`${base}/v1/tenants`, {
      headers: {
        'x-agentdb-issuer': 'https://evil.example',
        'x-agentdb-subject': 'ada',
        'x-agentdb-tenant-id': randomUUID(),
      },
    });
    if (forged.status !== 401 && forged.status !== 403) {
      throw new Error(`forged identity headers were not rejected (${forged.status})`);
    }
    const unauthenticated = await fetch(`${base}/v1/tenants`);
    if (unauthenticated.status !== 401 && unauthenticated.status !== 403) {
      throw new Error(`missing bearer was not rejected (${unauthenticated.status})`);
    }
    await seedTenant(base);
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
    let componentRows;
    await apiCore.connect();
    try {
      await expectDenied(apiCore, 'CREATE TABLE core.gate014_probe(id int)');
      await expectDenied(
        apiCore,
        "INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES (gen_random_uuid(), 'x', 'x')",
      );
      componentRows = (
        await apiCore.query(
          'SELECT component, version FROM core.component_versions ORDER BY component',
        )
      ).rows;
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
      const compatibility = evaluateComponentCompatibility(
        RELEASE_MANIFEST.components,
        componentRows,
      );
      if (!compatibility.compatible) throw new Error('six compatibility surfaces failed');
      if (componentRows.length !== COMPONENT_KEYS.length)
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
  },
};

export async function main(env = process.env) {
  seeded = false;
  const results = [];
  for (const id of GATES) {
    try {
      await checks[id](env);
      results.push({ gate: id, status: 'PASS' });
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
