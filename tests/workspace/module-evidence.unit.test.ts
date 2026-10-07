import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type {
  ApiArtifactTransferPort,
  ApiRequestScope,
  ApiRequestUnitOfWorkPort,
} from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from '../../services/api/src/errors.js';
import { handleModuleEvidence } from '../../services/api/src/module-evidence.js';

const attemptId = '11111111-1111-1111-1111-111111111111';
const artifactId = '22222222-2222-2222-2222-222222222222';
const path = `/v1/worker/attempts/${attemptId}/modules/cogit.invoice/commands/case.accept`;
const identity: RequestIdentity = {
  scope: 'worker',
  principalId: 'worker',
  requestId: 'request',
  correlationId: 'correlation',
  attemptId,
  attemptToken: 'authenticated-attempt-token',
};
const body = {
  generation: 3,
  executionId: '33333333-3333-3333-3333-333333333333',
  moduleVersion: '1.0.0',
  artifactSha256: 'a'.repeat(64),
  exportVersion: '1.0.0',
  contractId: 'invoice.accept.v1',
  input: { caseId: 'case' },
  workerRequestId: 'business-request',
};
const bytes = Buffer.from('\ufeff { "invoice" : 1 }\n', 'utf8');
function reference(data: Uint8Array = bytes): Record<string, unknown> {
  return {
    artifactId,
    handle: 'immutable://evidence/1',
    sha256: createHash('sha256').update(data).digest('hex'),
    byteLength: data.byteLength,
    purpose: 'invoice',
  };
}
async function* stream(data: Uint8Array): AsyncIterable<Uint8Array> {
  yield data.subarray(0, 3);
  yield data.subarray(3);
}

function harness(
  material: unknown = { materials: [reference()], maxBytes: 1048576 },
  data = bytes,
  requestIdentity: RequestIdentity = identity,
) {
  let active = false;
  let transactions = 0;
  const events: string[] = [];
  const query = vi.fn(async (query: { name: string; input: unknown }): Promise<unknown> => {
    expect(active).toBe(true);
    expect(query.name).toBe(
      requestIdentity.scope === 'worker' ? 'module.material' : 'module.resource_material',
    );
    return material;
  });
  const command = vi.fn(async (command: { name: string; input: unknown }): Promise<unknown> => {
    expect(active).toBe(true);
    expect(command.name).toBe(
      requestIdentity.scope === 'worker' ? 'module.command' : 'module.resource',
    );
    if ((command.input as Record<string, unknown>)['evidenceLoadFailed'])
      return { error: 'policy_denied' };
    return { accepted: true };
  });
  const unitOfWork: ApiRequestUnitOfWorkPort = {
    capability: 'api-request-unit-of-work',
    async run<T>(
      receivedIdentity: RequestIdentity,
      work: (scope: ApiRequestScope) => Promise<T>,
    ): Promise<T> {
      expect(receivedIdentity).toBe(requestIdentity);
      expect(active).toBe(false);
      const transaction = ++transactions;
      active = true;
      events.push(`begin:${transaction}`);
      try {
        const result = await work({
          queries: { capability: 'api-core-query', execute: query },
          commands: { capability: 'api-core-command', execute: command },
          authorize: async () => undefined,
        });
        events.push(`commit:${transaction}`);
        return result;
      } catch (error) {
        events.push(`rollback:${transaction}`);
        throw error;
      } finally {
        active = false;
      }
    },
  };
  const get = vi.fn(async (handle: string) => {
    expect(active).toBe(false);
    expect(handle.startsWith('immutable://')).toBe(true);
    events.push('get');
    return stream(data);
  });
  const artifacts: ApiArtifactTransferPort = {
    capability: 'api-artifact-transfer',
    get,
    put: async () => {
      throw new Error('unexpected write');
    },
    writeHandle: async () => {
      throw new Error('unexpected write');
    },
    verifyHandle: async () => {
      throw new Error('unexpected verification');
    },
  };
  return {
    input: {
      method: 'POST',
      path,
      body,
      identity: requestIdentity,
      idempotencyKey: 'attempt-request',
      unitOfWork,
      artifacts,
    },
    query,
    command,
    get,
    events,
  };
}

describe('module evidence boundary', () => {
  it('loads exact proof bytes for tenant resource create and action without worker context', async () => {
    const clientIdentity: RequestIdentity = {
      scope: 'tenant',
      tenantId: '44444444-4444-4444-4444-444444444444',
      principalId: 'client',
      requestId: 'r',
      correlationId: 'c',
    };
    for (const resourcePath of [
      '/v1/data/invoices',
      `/v1/data/invoices/${artifactId}/actions/close`,
    ]) {
      const h = harness(undefined, bytes, clientIdentity);
      const result = await handleModuleEvidence({
        ...h.input,
        path: resourcePath,
        body: { evidenceArtifactId: artifactId },
      });
      expect(result?.status).toBe(resourcePath.endsWith('close') ? 200 : 201);
      expect(h.query).toHaveBeenCalledWith({
        name: 'module.resource_material',
        input: expect.objectContaining({
          resourceKey: 'invoices',
          idempotencyKey: 'attempt-request',
          input: { evidenceArtifactId: artifactId },
        }),
      });
      const p = h.command.mock.calls[0]?.[0].input as Record<string, unknown>;
      expect(p['materials']).toHaveLength(1);
      expect(p).not.toHaveProperty('attemptId');
      expect(p).not.toHaveProperty('attemptToken');
      expect(h.events).toEqual(['begin:1', 'commit:1', 'get', 'begin:2', 'commit:2']);
    }
  });
  it('loads exact bytes outside transactions and submits text in a fresh command transaction', async () => {
    const h = harness();
    expect(await handleModuleEvidence(h.input)).toEqual({ status: 200, body: { accepted: true } });
    expect(h.events).toEqual(['begin:1', 'commit:1', 'get', 'begin:2', 'commit:2']);
    expect(h.get).toHaveBeenCalledWith('immutable://evidence/1');
    const request = {
      ...body,
      attemptId,
      moduleKey: 'cogit.invoice',
      exportKey: 'case.accept',
      kind: 'command',
      attemptToken: identity.attemptToken,
    };
    expect(h.query).toHaveBeenCalledWith({
      name: 'module.material',
      input: { ...request, idempotencyKey: 'attempt-request' },
    });
    const ref = reference();
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: {
        ...request,
        idempotencyKey: 'attempt-request',
        materials: [
          {
            artifactId,
            sha256: ref['sha256'],
            byteLength: bytes.length,
            text: bytes.toString('utf8'),
          },
        ],
      },
    });
  });

  it('commits a durable policy denial before returning HTTP 403', async () => {
    const h = harness();
    const denial = { error: 'policy_denied', coverage: [{ outcome: 'deny' }] };
    h.command.mockResolvedValue(denial);
    expect(await handleModuleEvidence(h.input)).toEqual({ status: 403, body: denial });
    expect(h.events.at(-1)).toBe('commit:2');
  });

  it('supports commands without evidence or an artifact provider', async () => {
    const h = harness({ materials: [], maxBytes: 1048576 });
    const { method, path, body, identity, idempotencyKey, unitOfWork } = h.input;
    const input = { method, path, body, identity, idempotencyKey, unitOfWork };
    expect((await handleModuleEvidence(input))?.status).toBe(200);
    expect(h.get).not.toHaveBeenCalled();
    expect(h.events).toEqual(['begin:1', 'commit:1', 'begin:2', 'commit:2']);
  });

  it('commits a denied receipt without domain effects when the artifact provider is missing', async () => {
    const h = harness();
    const { method, path, body, identity, idempotencyKey, unitOfWork } = h.input;
    const input = { method, path, body, identity, idempotencyKey, unitOfWork };
    await expect(handleModuleEvidence(input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it('deduplicates identical references with different purposes', async () => {
    const h = harness({
      materials: [reference(), { ...reference(), purpose: 'receipt' }],
      maxBytes: bytes.length,
    });
    await handleModuleEvidence(h.input);
    expect(h.get).toHaveBeenCalledTimes(1);
    const request = h.command.mock.calls[0]?.[0].input as Record<string, unknown>;
    expect(request['materials']).toHaveLength(1);
  });

  it.each([
    { ...reference(), sha256: 'b'.repeat(64) },
    { ...reference(), handle: 'immutable://different' },
    { ...reference(), byteLength: bytes.length + 1 },
    { ...reference(), artifactId: '44444444-4444-4444-4444-444444444444', sha256: 'b'.repeat(64) },
  ])('rejects conflicting duplicate identities or handles before fetching', async (conflict) => {
    const h = harness({ materials: [reference(), conflict], maxBytes: 1048576 });
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.get).not.toHaveBeenCalled();
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it.each([
    null,
    {},
    { materials: [], maxBytes: 1048577 },
    { materials: [], maxBytes: 0 },
    { materials: [], maxBytes: 1.5 },
    { materials: [reference()], maxBytes: bytes.length - 1 },
    { materials: [{ ...reference(), byteLength: -1 }], maxBytes: 1048576 },
    { materials: [{ ...reference(), byteLength: 1.5 }], maxBytes: 1048576 },
    { materials: [{ ...reference(), sha256: 'A'.repeat(64) }], maxBytes: 1048576 },
    { materials: [{ ...reference(), artifactId: 'not-an-id' }], maxBytes: 1048576 },
    { materials: [{ ...reference(), handle: 'secret\nlocation' }], maxBytes: 1048576 },
    { materials: [{ ...reference(), purpose: '' }], maxBytes: 1048576 },
  ])('rejects malformed authoritative commitments', async (material) => {
    const h = harness(material);
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.get).not.toHaveBeenCalled();
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it('bounds unique references before fetching', async () => {
    const materials = Array.from({ length: 17 }, (_, index) => ({
      ...reference(),
      artifactId: `${index.toString(16).padStart(8, '0')}-4444-4444-4444-444444444444`,
      handle: `immutable://${index}`,
    }));
    const h = harness({ materials, maxBytes: 1048576 });
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.get).not.toHaveBeenCalled();
  });

  it('bounds total committed bytes before fetching', async () => {
    const materials = [
      reference(),
      {
        ...reference(),
        artifactId: '44444444-4444-4444-4444-444444444444',
        handle: 'immutable://second',
      },
    ];
    const h = harness({ materials, maxBytes: bytes.length });
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.get).not.toHaveBeenCalled();
  });

  it.each([
    Buffer.from('altered bytes'),
    bytes.subarray(0, bytes.length - 1),
    Buffer.concat([bytes, Buffer.from('x')]),
  ])('rejects altered, truncated, and oversized bytes', async (received) => {
    const h = harness(undefined, received);
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
    expect(h.events).toEqual(['begin:1', 'commit:1', 'get', 'begin:2', 'commit:2']);
  });

  it('rejects invalid UTF8 even with matching byte commitments', async () => {
    const invalidUtf8 = Buffer.from([0xc3, 0x28]);
    const h = harness({ materials: [reference(invalidUtf8)], maxBytes: 1048576 }, invalidUtf8);
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it('suppresses provider exception details', async () => {
    const h = harness();
    h.get.mockRejectedValue(new Error('credential=secret storage://private'));
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it('bounds zero-byte stream chunks', async () => {
    const h = harness();
    h.get.mockImplementation(async () =>
      (async function* () {
        for (let index = 0; index < 4097; index++) yield new Uint8Array();
      })(),
    );
    await expect(handleModuleEvidence(h.input)).resolves.toMatchObject({
      status: 403,
      body: { error: 'policy_denied' },
    });
    expect(h.command).toHaveBeenCalledWith({
      name: 'module.command',
      input: expect.objectContaining({ evidenceLoadFailed: true, materials: [] }),
    });
  });

  it.each([
    'materials',
    'attemptToken',
    'attemptId',
    'moduleKey',
    'exportKey',
    'kind',
    'handle',
    'idempotencyKey',
  ])('rejects caller-supplied %s authority', async (key) => {
    const h = harness();
    await expect(
      handleModuleEvidence({ ...h.input, body: { ...body, [key]: 'forged' } }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(h.query).not.toHaveBeenCalled();
    expect(h.get).not.toHaveBeenCalled();
  });

  it('requires an authenticated matching worker identity', async () => {
    const h = harness();
    for (const unauthorized of [
      { ...identity, scope: 'tenant' as const },
      { ...identity, attemptToken: '' },
      { ...identity, attemptId: artifactId },
    ]) {
      await expect(
        handleModuleEvidence({ ...h.input, identity: unauthorized }),
      ).rejects.toMatchObject({ code: 'permission_denied' });
    }
    expect(h.query).not.toHaveBeenCalled();
  });

  it('lets unrelated methods and routes fall through without querying', async () => {
    const h = harness();
    expect(await handleModuleEvidence({ ...h.input, method: 'GET' })).toBeUndefined();
    expect(
      await handleModuleEvidence({ ...h.input, path: path.replace('/commands/', '/queries/') }),
    ).toBeUndefined();
    expect(h.query).not.toHaveBeenCalled();
  });

  it('propagates a fresh SQL fence recheck failure without committing the command', async () => {
    const h = harness();
    h.command.mockRejectedValue(new HttpCommandError('stale_attempt', 'fence recheck'));
    await expect(handleModuleEvidence(h.input)).rejects.toMatchObject({ code: 'stale_attempt' });
    expect(h.events).toEqual(['begin:1', 'commit:1', 'get', 'begin:2', 'rollback:2']);
  });
});
