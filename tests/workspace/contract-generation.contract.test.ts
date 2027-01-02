import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  API_VERSION,
  HTTP_OPERATIONS,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from '../../packages/contracts/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';
import {
  AgentDbClient,
  SDK_SURFACE as GENERATED_SDK_SURFACE,
} from '../../packages/sdk/src/index.ts';
import { generateContractArtifacts } from '../../scripts/generate-contracts.mjs';
import {
  assertGeneratedFiles,
  checkGeneratedContracts,
} from '../../scripts/check-generated-contracts.mjs';
import { assertManifestMigrations } from '../../scripts/generate-contracts/manifest.mjs';
import { discoverCoreMigrations } from '../../packages/db-core/src/migration/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function runPythonProbe(name: string, script: string): string {
  const path = join(repoRoot, `.tmp-${name}.py`);
  writeFileSync(path, script, 'utf8');
  try {
    return execSync(`python ${path}`, { cwd: repoRoot, encoding: 'utf8' });
  } finally {
    unlinkSync(path);
  }
}

describe('contract generation', () => {
  it('matches the migration runner and rejects stale or reordered release metadata', () => {
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
    expect(manifest.core.migrations).toEqual(
      discoverCoreMigrations(repoRoot).map((m) => m.identity),
    );
    expect(RELEASE_MANIFEST.core.migrations).toEqual(manifest.core.migrations);
    for (const migrations of [
      manifest.core.migrations.slice(0, -1),
      [...manifest.core.migrations].reverse(),
    ]) {
      expect(() => assertManifestMigrations(repoRoot, { core: { migrations } })).toThrow(
        'release-manifest migrations do not match migrations/core',
      );
    }
  });
  it('checks Python transport errors, redirects, timeouts, and resolved annotations', () => {
    execFileSync('python', ['-m', 'unittest', 'discover', '-s', 'clients/python/tests'], {
      cwd: repoRoot,
      env: { ...process.env, PYTHONPATH: join(repoRoot, 'clients/python') },
      stdio: 'pipe',
    });
  });
  it('generates concrete OpenAPI with security schemes and bounded schemas', () => {
    const openapi = JSON.parse(readFileSync(join(repoRoot, 'docs/openapi.json'), 'utf8')) as {
      components: {
        securitySchemes: Record<string, unknown>;
        schemas: Record<string, { type?: string; properties?: Record<string, unknown> }>;
      };
      paths: Record<string, Record<string, { security?: unknown[]; parameters?: unknown[] }>>;
    };
    expect(Object.keys(openapi.components.securitySchemes).sort()).toEqual([
      'attemptAuth',
      'oidcBearer',
      'poolWorkerCredential',
      'providerCallbackSignature',
      'providerDispatchCredential',
    ]);
    expect(openapi.components.schemas.CreateTenantRequest).toMatchObject({
      type: 'object',
      additionalProperties: false,
    });
    expect(openapi.components.schemas.CreateTenantRequest.properties?.slug).toMatchObject({
      pattern: expect.any(String),
    });
    expect(openapi.paths['/health'].get.security).toEqual([]);
    expect(openapi.paths['/v1/queries'].post.security).toEqual([{ oidcBearer: [] }]);
    expect(openapi.paths['/v1/queries'].post.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true }),
      ]),
    );
    for (const path of [
      '/v1/tenant/timeline',
      '/v1/cases/{caseId}/timeline',
      '/v1/tasks/{taskId}/timeline',
      '/v1/runs/{runId}/events',
      '/v1/executions/{executionId}/timeline',
      '/v1/objects/{objectId}/timeline',
    ]) {
      expect(openapi.paths[path]?.get.parameters, `timeline parameters for ${path}`).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'limit', in: 'query' }),
          expect.objectContaining({ name: 'after', in: 'query' }),
          expect.objectContaining({ name: 'purpose', in: 'query' }),
        ]),
      );
    }
    expect(openapi.paths['/v1/worker/claims'].post.security).toEqual([
      { poolWorkerCredential: [] },
    ]);
    expect(openapi.paths['/v1/worker/claims'].post.responses['204']).toEqual({
      description: 'No work available',
    });
    expect(openapi.paths['/v1/worker/module-readiness'].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'installationId',
          in: 'query',
          required: true,
          schema: { $ref: '#/components/schemas/AgentDbId' },
        }),
      ]),
    );
    expect(openapi.paths['/v1/provider-callbacks/{provider}'].post.security).toEqual([
      { providerCallbackSignature: [] },
    ]);
    expect(openapi.components.securitySchemes.providerCallbackSignature).toMatchObject({
      name: 'X-AgentDb-Signature',
    });
    expect(openapi.paths['/v1/provider-callbacks/{provider}'].post.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'X-AgentDb-Timestamp', in: 'header', required: true }),
        expect.objectContaining({
          name: 'provider',
          in: 'path',
          schema: expect.objectContaining({ pattern: expect.stringMatching(/^\^/) }),
        }),
      ]),
    );
    expect(
      openapi.paths['/v1/provider-callbacks/{provider}'].post.parameters?.find(
        (param: { name?: string; schema?: { format?: string } }) => param.name === 'provider',
      )?.schema?.format,
    ).not.toBe('uuid');
  });

  it('exposes every catalog operation in OpenAPI and both client classes', () => {
    const doc = JSON.parse(readFileSync(join(repoRoot, 'docs/openapi.json'), 'utf8'));
    const pythonMethods = new Set<string>(
      JSON.parse(
        runPythonProbe(
          'client-methods',
          `
import json
from clients.python.agentdb import AgentDbClient
print(json.dumps([name for name, value in vars(AgentDbClient).items() if callable(value)]))
`,
        ),
      ),
    );
    const ids = HTTP_OPERATIONS.map((op) => op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    const documented = Object.values<Record<string, { operationId?: string }>>(doc.paths).flatMap(
      (path) =>
        Object.values(path)
          .map((item) => item.operationId)
          .filter(Boolean),
    );
    expect(documented.sort()).toEqual(ids.sort());
    for (const op of HTTP_OPERATIONS) {
      expect(Reflect.get(AgentDbClient.prototype, op.operationId)).toBeTypeOf('function');
      expect(pythonMethods.has(op.operationId), op.operationId).toBe(true);
      const item = doc.paths[op.path][op.method.toLowerCase()];
      expect(item.operationId).toBe(op.operationId);
      const media = op.responseContentType ?? 'application/json';
      expect(item.responses[op.status].content[media].schema.$ref).toBe(
        '#/components/schemas/' + op.response,
      );
      if (op.emptyStatus) expect(item.responses[op.emptyStatus]).not.toHaveProperty('content');
      if (op.requestContentType === 'application/octet-stream') {
        expect(item.requestBody.content[op.requestContentType].schema).toEqual({
          type: 'string',
          format: 'binary',
        });
      } else if (op.request) {
        expect(item.requestBody.content['application/json'].schema.$ref).toBe(
          '#/components/schemas/' + op.request,
        );
      } else expect(item).not.toHaveProperty('requestBody');
    }
  });

  it('preserves typed SDK surface and AgentDbClientError semantics', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const client = new AgentDbClient({
      baseUrl: 'http://127.0.0.1:9',
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(
          JSON.stringify({
            code: 'not_found',
            message: 'missing tenant',
            correlationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            retryable: false,
            details: { resource: 'tenant' },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    await expect(
      client.createTenant(
        { slug: 'acme', displayName: 'Acme' },
        { bearerToken: 'jwt-token', idempotencyKey: 'key-1' },
      ),
    ).rejects.toMatchObject({
      name: 'AgentDbClientError',
      code: 'not_found',
      correlationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      retryable: false,
      status: 404,
      details: { resource: 'tenant' },
    });
    expect(calls[0]?.init.headers).toMatchObject({
      authorization: 'Bearer jwt-token',
      'idempotency-key': 'key-1',
    });
    await expect(
      client.providerCallback(
        'stripe',
        {
          credentialAccount: 'acct',
          operation: 'charge',
          idempotencyKey: 'callback-1',
          deliveryId: 'delivery-1',
          result: 'succeeded',
        },
        { providerSignature: 'signed', providerTimestamp: '1725372000' },
      ),
    ).rejects.toMatchObject({ name: 'AgentDbClientError' });
    expect(calls[1]?.init.headers).toMatchObject({
      'x-agentdb-signature': 'signed',
      'x-agentdb-timestamp': '1725372000',
    });
    expect(GENERATED_SDK_SURFACE).toBe(SDK_SURFACE);
    expect(typeof client.getRun).toBe('function');
  });

  it('passes the loaded installation selector in worker readiness requests', async () => {
    const urls: string[] = [];
    const installationId = '00000000-0000-4000-8000-000000000001';
    const client = new AgentDbClient({
      baseUrl: 'http://127.0.0.1:9',
      fetchImpl: async (url) => {
        urls.push(String(url));
        return new Response(
          JSON.stringify({
            ready: true,
            installationId,
            agentVersionId: '00000000-0000-4000-8000-000000000002',
            deploymentId: '00000000-0000-4000-8000-000000000003',
            poolId: '00000000-0000-4000-8000-000000000004',
            cohortStatus: 'retained',
            databasePackages: [],
            failures: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    const readiness = await client.getWorkerModuleReadiness(
      { installationId },
      { serviceToken: 'worker-credential' },
    );
    expect(readiness.cohortStatus).toBe('retained');
    expect(new URL(urls[0]!).searchParams.get('installationId')).toBe(installationId);
  });

  it('generates importable Python client with AgentDbError semantics', () => {
    const generated = readFileSync(join(repoRoot, 'clients/python/agentdb/generated.py'), 'utf8');
    expect(generated).toContain('class AgentDbClient');
    expect(generated).toContain('class AgentDbError(Exception)');
    expect(generated).not.toMatch(/^@dataclass\(frozen=True\)\nclass AgentDbError:/m);
    expect(generated).toContain('def _decode(');
    expect(generated).toContain('def getWorkerModuleReadiness(self, installationId: str,');
    execSync(
      'python -m py_compile clients/python/agentdb/generated.py clients/python/agentdb/__init__.py',
      {
        cwd: repoRoot,
        stdio: 'pipe',
      },
    );
    const probe = execSync(
      `python -c "import sys; sys.path.insert(0, 'clients/python'); from agentdb import AgentDbClient, AgentDbError; print(AgentDbError.__name__, issubclass(AgentDbError, Exception))"`,
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(probe.trim()).toBe('AgentDbError True');
    const errorProbe = runPythonProbe(
      'agentdb-error',
      `import json
import sys
from io import BytesIO
from urllib.error import HTTPError

sys.path.insert(0, 'clients/python')
import agentdb.generated as generated
from agentdb import AgentDbClient, AgentDbError, AgentDbRequestOptions

client = AgentDbClient('http://127.0.0.1:9')
payload = json.dumps({
    'code': 'not_found',
    'message': 'missing',
    'correlationId': '00000000-0000-4000-8000-000000000000',
    'retryable': False,
    'details': {},
}).encode()

def fail(*args, **kwargs):
    raise HTTPError('http://127.0.0.1:9/v1/admin/tenants', 404, 'missing', {}, BytesIO(payload))

client._opener.open = fail
exc = None
try:
    client.createTenant(
        {'slug': 'acme', 'displayName': 'Acme'},
        AgentDbRequestOptions(bearer_token='t', idempotency_key='k'),
    )
except AgentDbError as err:
    exc = err
print(type(exc).__name__, exc.code if exc else None)
`,
    );
    expect(errorProbe.trim()).toBe('AgentDbError not_found');
    const typedProbe = runPythonProbe(
      'agentdb-typed',
      `import json
import sys

sys.path.insert(0, 'clients/python')
import agentdb.generated as generated
from agentdb import AgentDbClient

client = AgentDbClient('http://127.0.0.1:9')

class FakeResp:
    def __init__(self, payload):
        self._payload = payload.encode('utf-8')
    def read(self):
        return self._payload
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False

client._opener.open = lambda *a, **k: FakeResp(
    json.dumps({'status': 'alive', 'service': 'api'})
)
result = client.getHealth()
print(type(result).__name__, result.status, result.service)
`,
    );
    expect(typedProbe.trim()).toBe('HealthResponse alive api');
    const omittedFieldsProbe = runPythonProbe(
      'agentdb-omitted-fields',
      `import json
import sys

sys.path.insert(0, 'clients/python')
from agentdb.generated import AgentDbClient, AcceptCaseIntakeRequest

body = AcceptCaseIntakeRequest(
    source='mail',
    externalEventId='evt-1',
    artifactId='00000000-0000-4000-8000-000000000001',
    artifact={'kind': 'mail'},
    sourceType='mailbox',
)
serialized = json.loads(AgentDbClient._serialize(body).decode('utf-8'))
print('inboxId' in serialized, serialized['source'])
`,
    );
    expect(omittedFieldsProbe.trim()).toBe('False mail');
  });

  it('passes drift checks across OpenAPI, SDK, Python, and release manifest', async () => {
    const result = await checkGeneratedContracts(repoRoot);
    expect(result.ok).toBe(true);
    const openapi = readFileSync(join(repoRoot, 'docs/openapi.json'), 'utf8');
    const sdk = readFileSync(join(repoRoot, 'packages/sdk/src/generated.ts'), 'utf8');
    const python = readFileSync(join(repoRoot, 'clients/python/agentdb/generated.py'), 'utf8');
    expect(RELEASE_MANIFEST.components).toEqual({
      product: PRODUCT_VERSION,
      schema: SCHEMA_SURFACE,
      api: API_VERSION,
      queue: QUEUE_SURFACE,
      openapi: result.digest,
      sdk: SDK_SURFACE,
    });
    expect(RELEASE_MANIFEST.generatedClients).toEqual({
      typescript: result.sdkDigest,
      python: result.pythonDigest,
    });
    expect(sha256(openapi)).toBe(result.digest);
    expect(sha256(sdk)).toBe(result.sdkDigest);
    expect(sha256(python)).toBe(result.pythonDigest);
  });

  it('regenerates deterministically and rejects drift in each published file', async () => {
    const generatedPaths = [
      'docs/openapi.json',
      'docs/release-manifest.json',
      'packages/contracts/src/catalog-operations.ts',
      'packages/platform-runtime/src/release-manifest.ts',
      'packages/sdk/src/generated.ts',
      'clients/python/agentdb/generated.py',
      'clients/python/agentdb/__init__.py',
    ];
    const scratch = mkdtempSync(join(tmpdir(), 'contract-regeneration-'));
    try {
      const first = join(scratch, 'first');
      const second = join(scratch, 'second');
      await generateContractArtifacts(repoRoot, first);
      await generateContractArtifacts(repoRoot, second);
      assertGeneratedFiles(repoRoot, first);
      assertGeneratedFiles(first, second);
      for (const path of generatedPaths) {
        const file = join(first, path);
        const original = readFileSync(file);
        writeFileSync(file, 'stale');
        expect(() => assertGeneratedFiles(first, second)).toThrow(path);
        writeFileSync(file, original);
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
