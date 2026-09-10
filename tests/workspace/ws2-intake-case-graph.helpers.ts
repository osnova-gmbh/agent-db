import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

export type Ws2Stack = QueryWaitStack;

export async function startWs2Stack(): Promise<Ws2Stack> {
  return startQueryWaitStack({
    project: 'agentdb-ws2-intake-case-graph',
    port: 55520,
    adminPort: 18160,
  });
}

export async function acceptIntake(
  stack: Ws2Stack,
  key: string,
  options?: { source?: string; body?: string; classification?: string },
): Promise<{
  response: { status: number; body: Record<string, unknown> };
  request: Record<string, unknown>;
}> {
  const source = options?.source ?? 'api';
  const artifact = await finalizeArtifactViaApi(
    stack,
    options?.body ?? `intake:${key}`,
    `${key}-artifact`,
    {
      mediaType: 'application/json',
      ...(options?.classification ? { classification: options.classification } : {}),
    },
  );
  const request = {
    source,
    externalEventId: `${key}-${randomUUID()}`,
    artifactId: artifact.artifactId,
    artifact: {
      sha256: artifact.sha256,
      byteLength: artifact.byteLength,
      mediaType: artifact.mediaType,
      classification: artifact.classification,
    },
    sourceType: 'api.upload',
    sourceMetadata: { channel: source },
  };
  const response = await stack.post('/v1/case-intakes', request, stack.ada(`${key}-accept`));
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return { response, request };
}

export async function proposeCreate(
  stack: Ws2Stack,
  intakeId: string,
  expectedVersion: number,
  key: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await stack.post(
    `/v1/case-intakes/${intakeId}/resolution-candidates`,
    {
      expectedVersion,
      disposition: 'create',
      resolverVersion: 'ws2-test.v1',
      confidence: 0.99,
      evidenceRefs: [],
    },
    stack.ada(`${key}-candidate`),
  );
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response;
}

export async function resolveCreate(
  stack: Ws2Stack,
  intakeId: string,
  candidateId: string,
  expectedVersion: number,
  key: string,
  template?: { key: string; version: number },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await stack.post(
    `/v1/case-intakes/${intakeId}/resolve`,
    {
      expectedVersion,
      candidateId,
      disposition: 'create',
      caseTitle: `Resolved ${key}`,
      ...(template
        ? { startTemplateKey: template.key, startTemplateVersion: template.version }
        : {}),
    },
    stack.ada(`${key}-resolve`),
  );
  return response;
}
