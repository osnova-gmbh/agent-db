import type { CoordinatorCommandPort } from '@agentdb/application';

export interface ProjectionRebuildRequest {
  readonly projectionKey: 'case.lifecycle' | 'task.lifecycle' | 'run.lifecycle';
  readonly tenantId: string;
  readonly scopeId: string;
}

interface ProjectionRebuildClaim {
  readonly claimId: string;
  readonly generation: number;
  readonly token: Buffer;
}

const REBUILD_ERROR_CODES = [
  'capability_not_installed',
  'validation_failed',
  'conflict',
  'not_found',
  'forbidden',
  'unavailable',
  'failpoint',
] as const;

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  return REBUILD_ERROR_CODES.find((code) => message.includes(code)) ?? 'validation_failed';
}

export async function runProjectionRebuild(
  commands: CoordinatorCommandPort,
  instanceId: string,
  request: ProjectionRebuildRequest,
): Promise<Record<string, unknown>> {
  const claim = (await commands.execute({
    name: 'coordinator.maintenance.claim',
    input: {
      jobKind: 'projection.rebuild',
      resourceType: 'tenant',
      resourceId: request.tenantId,
      claimedBy: instanceId,
      leaseSeconds: 300,
    },
    fence: 'projection-rebuild',
  })) as ProjectionRebuildClaim;
  let result: Record<string, unknown>;
  try {
    result = (await commands.execute({
      name: 'coordinator.projection.rebuild',
      input: { ...request, ...claim },
      fence: 'projection-rebuild',
    })) as Record<string, unknown>;
  } catch (error) {
    await commands
      .execute({
        name: 'coordinator.projection.rebuild_failure',
        input: { ...request, ...claim, errorCode: errorCode(error) },
        fence: 'projection-rebuild',
      })
      .catch(() => undefined);
    await commands
      .execute({
        name: 'coordinator.maintenance.fail',
        input: { ...claim, error: { code: errorCode(error) } },
        fence: 'projection-rebuild',
      })
      .catch(() => undefined);
    throw error;
  }
  await commands.execute({
    name: 'coordinator.maintenance.finish',
    input: claim,
    fence: 'projection-rebuild',
  });
  return result;
}
