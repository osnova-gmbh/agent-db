import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  API_VERSION,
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
import { checkGeneratedContracts } from '../../scripts/check-generated-contracts.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('Sprint 014 contract generation', () => {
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
    expect(openapi.paths['/v1/runs/{runId}/events'].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'limit', in: 'query' }),
        expect.objectContaining({ name: 'after', in: 'query' }),
      ]),
    );
    expect(openapi.paths['/v1/worker/claims'].post.security).toEqual([
      { poolWorkerCredential: [] },
    ]);
    expect(openapi.paths['/v1/provider-callbacks/{provider}'].post.security).toEqual([
      { providerCallbackSignature: [] },
    ]);
    expect(openapi.components.securitySchemes.providerCallbackSignature).toMatchObject({
      name: 'X-AgentDb-Signature',
    });
    expect(openapi.paths['/v1/provider-callbacks/{provider}'].post.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'X-AgentDb-Timestamp', in: 'header', required: true }),
      ]),
    );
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

  it('generates importable Python client with AgentDbError semantics', () => {
    const generated = readFileSync(join(repoRoot, 'clients/python/agentdb/generated.py'), 'utf8');
    expect(generated).toContain('class AgentDbClient');
    expect(generated).toContain('class AgentDbError');
    execSync(
      'python -m py_compile clients/python/agentdb/generated.py clients/python/agentdb/__init__.py',
      {
        cwd: repoRoot,
        stdio: 'pipe',
      },
    );
    const probe = execSync(
      `python -c "import sys; sys.path.insert(0, 'clients/python'); from agentdb import AgentDbClient, AgentDbError; print(AgentDbError.__name__)"`,
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(probe.trim()).toBe('AgentDbError');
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

  it('regenerates deterministically without dirty output', () => {
    const generatedPaths = [
      'docs/openapi.json',
      'docs/release-manifest.json',
      'packages/contracts/src/catalog-operations.ts',
      'packages/platform-runtime/src/release-manifest.ts',
      'packages/sdk/src/generated.ts',
      'clients/python/agentdb/generated.py',
      'clients/python/agentdb/__init__.py',
    ];
    const before = generatedPaths.map((path) => readFileSync(join(repoRoot, path), 'utf8'));
    execSync('node scripts/generate-contracts.mjs', { cwd: repoRoot, stdio: 'pipe' });
    execSync('node scripts/generate-contracts.mjs', { cwd: repoRoot, stdio: 'pipe' });
    const after = generatedPaths.map((path) => readFileSync(join(repoRoot, path), 'utf8'));
    expect(after).toEqual(before);
    expect(() =>
      execSync('node scripts/check-generated-contracts.mjs', { cwd: repoRoot, stdio: 'pipe' }),
    ).not.toThrow();
  });
});
