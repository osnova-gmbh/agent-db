import { createHash } from 'node:crypto';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import { readArtifactBytes } from './worker-binary-artifacts.js';
export const PROVIDER_EVIDENCE_BYTES = 1_000_000;
export async function handleProviderDispatch(input: {
  method: string;
  path: string;
  body: unknown;
  identity: RequestIdentity;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<{ status: number; body?: unknown; bytes?: Buffer }> {
  const match =
    /^\/v1\/provider-dispatches\/([0-9a-f-]{36})(?:\/(validate|consume|evidence)|\/artifacts\/([0-9a-f-]{36})\/bytes)?$/.exec(
      input.path,
    );
  if (!match) throw new HttpCommandError('route_not_found', 'provider dispatch');
  const base = { attemptId: match[1]!, providerToken: input.identity.providerToken };
  const query = (name: string, extra: object = {}) =>
    input.unitOfWork.run(input.identity, (scope) =>
      scope.queries.execute({ name, input: { ...base, ...extra } }),
    );
  if (input.method === 'GET' && match[3]) {
    const metadata = (await query('provider.artifacts.get', { artifactId: match[3] })) as Record<
      string,
      unknown
    >;
    const bytes = await readArtifactBytes(metadata, input.artifacts);
    await query('provider.artifacts.get', { artifactId: match[3] });
    return { status: 200, bytes };
  }
  if (input.method === 'GET' && !match[2])
    return { status: 200, body: await query('provider.dispatch.get') };
  const body = input.body as Record<string, unknown>;
  if (
    !body ||
    typeof body !== 'object' ||
    !Number.isInteger(body['generation']) ||
    Number(body['generation']) < 1
  )
    throw new HttpCommandError('validation_failed', 'generation');
  if (match[2] === 'validate' || match[2] === 'consume') {
    if (typeof body['inputSha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(body['inputSha256']))
      throw new HttpCommandError('validation_failed', 'inputSha256');
    return {
      status: 200,
      body: await query('provider.dispatch.' + match[2], {
        generation: body['generation'],
        inputSha256: body['inputSha256'],
      }),
    };
  }
  if (input.method !== 'POST' || match[2] !== 'evidence')
    throw new HttpCommandError('route_not_found', 'provider dispatch');
  if (body['mediaType'] !== 'application/json' || typeof body['content'] !== 'string')
    throw new HttpCommandError('validation_failed', 'evidence JSON');
  const bytes = Buffer.from(body['content'], 'utf8');
  if (
    bytes.length > PROVIDER_EVIDENCE_BYTES ||
    bytes.toString('utf8') !== body['content'] ||
    body['content'].includes('\0')
  )
    throw new HttpCommandError('validation_failed', 'bounded evidence');
  try {
    JSON.parse(body['content']);
  } catch {
    throw new HttpCommandError('validation_failed', 'evidence JSON');
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (body['sha256'] !== sha256) throw new HttpCommandError('validation_failed', 'evidence hash');
  const key = 'provider-evidence:' + base.attemptId + ':' + sha256;
  const common = { ...base, generation: body['generation'], sha256, byteLength: bytes.length };
  const allocation = (await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: 'provider.evidence.allocate',
      input: { ...common, idempotencyKey: key + ':allocate' },
    }),
  )) as Record<string, unknown>;
  const upload = (await query('provider.evidence.upload.get', {
    uploadId: allocation['uploadId'],
  })) as Record<string, unknown>;
  if (upload['sha256'] !== sha256 || upload['byteLength'] !== bytes.length)
    throw new HttpCommandError('validation_failed', 'provider upload commitment');
  if (upload['lifecycle'] === 'allocated') {
    if (Date.parse(String(upload['expiresAt'])) <= Date.now())
      throw new HttpCommandError('stale_attempt', 'expired evidence upload');
    await input.artifacts.writeHandle(
      String(upload['handle']),
      (async function* () {
        yield bytes;
      })(),
      { sha256, size: bytes.length },
    );
    await input.artifacts.verifyHandle(String(upload['handle']), { sha256, size: bytes.length });
    await query('provider.evidence.upload.get', { uploadId: allocation['uploadId'] });
  }
  const result = await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: 'provider.evidence.finalize',
      input: { ...common, uploadId: allocation['uploadId'], idempotencyKey: key + ':finalize' },
    }),
  );
  const canonical = (await query('provider.artifacts.get', {
    artifactId: (result as Record<string, unknown>)['artifactId'],
  })) as Record<string, unknown>;
  await input.artifacts.verifyHandle(String(canonical['handle']), { sha256, size: bytes.length });
  await query('provider.artifacts.get', { artifactId: canonical['artifactId'] });
  return { status: 201, body: result };
}
