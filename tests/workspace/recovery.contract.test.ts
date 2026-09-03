import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
import { checkGeneratedContracts } from '../../scripts/check-generated-contracts.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('recovery contract schemas', () => {
  it('fails when OpenAPI, SDK, and release surfaces drift', async () => {
    const result = await checkGeneratedContracts(repoRoot);
    expect(result.ok).toBe(true);
    const openapi = readFileSync(join(repoRoot, 'docs/openapi.json'), 'utf8');
    expect(createHash('sha256').update(openapi, 'utf8').digest('hex')).toBe(
      RELEASE_MANIFEST.components.openapi,
    );
    expect(RELEASE_MANIFEST.components).toMatchObject({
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
    expect(GENERATED_SDK_SURFACE).toBe(SDK_SURFACE);
    expect(HTTP_OPERATIONS.some((operation) => operation.operationId === 'acceptQuery')).toBe(true);
    expect(HTTP_OPERATIONS.some((operation) => operation.operationId === 'claimWork')).toBe(true);
    expect(HTTP_OPERATIONS.some((operation) => operation.operationId === 'createCase')).toBe(true);
    expect(HTTP_OPERATIONS.some((operation) => operation.operationId === 'getArtifact')).toBe(true);
    expect(HTTP_OPERATIONS.some((operation) => operation.operationId === 'prepareAction')).toBe(
      true,
    );
    const client = new AgentDbClient({ baseUrl: 'http://127.0.0.1:0' });
    expect(typeof client.acceptQuery).toBe('function');
    expect(typeof client.getRun).toBe('function');
    expect(typeof client.claimWork).toBe('function');
    expect(typeof client.createCase).toBe('function');
    expect(typeof client.getArtifact).toBe('function');
    expect(typeof client.prepareAction).toBe('function');
  });
});
