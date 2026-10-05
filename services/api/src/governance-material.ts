import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import {
  parseEvaluateGovernanceRequest,
  parseWorkerPrepareActionRequest,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import { artifactJson } from './artifact-json.js';

export async function handleGovernanceMaterial(input: {
  path: string;
  body: unknown;
  identity: RequestIdentity;
  idempotencyKey: string;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<{ status: number; body: unknown } | undefined> {
  const match =
    /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/(actions|governance\/evaluations)$/.exec(
      input.path,
    );
  if (!match) return undefined;
  const isAction = match[2] === 'actions';
  const action = isAction ? parseWorkerPrepareActionRequest(input.body) : undefined;
  if (action && !action.governanceSnapshotId) return undefined;
  const parsed = action ?? parseEvaluateGovernanceRequest(input.body);
  const request = { ...parsed, executionId: match[1] };
  const material = (await input.unitOfWork.run(input.identity, (scope) =>
    scope.queries.execute({
      name: 'governance.material',
      input: request,
    }),
  )) as Record<string, unknown>;
  if (!material || typeof material !== 'object')
    throw new HttpCommandError('validation_failed', 'governance material');
  const [manifest, evidence] = await Promise.all([
    artifactJson(material['manifest'], input.artifacts, 65536),
    artifactJson(material['evidence'], input.artifacts, 65536),
  ]);
  const payload: Record<string, unknown> = {
    ...request,
    manifestJson: manifest.text,
    evidenceJson: evidence.text,
    idempotencyKey: input.idempotencyKey,
  };
  if (action) payload['actionKey'] = action.idempotencyKey;
  const result = await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: isAction ? 'actions.prepare' : 'governance.evaluate',
      input: payload,
    }),
  );
  return { status: isAction ? 201 : 200, body: result };
}
