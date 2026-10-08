import {
  parseMarkModelSpendUncertainRequest,
  parseReconcileModelSpendRequest,
  parseReserveModelSpendRequest,
  parseSettleModelSpendRequest,
  type RequestIdentity,
} from '@agentdb/contracts';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
const ID = '[0-9a-f-]{36}';

export function dispatchModelSpendHttp(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
): Result | undefined {
  if (method !== 'POST') return undefined;

  const reserve = new RegExp(`^/v1/worker/executions/(${ID})/model-spend/reservations$`).exec(path);
  if (reserve) {
    return command(
      'model-spend.reserve',
      {
        executionId: reserve[1],
        ...parseReserveModelSpendRequest(body),
        attemptToken: identity.attemptToken,
      },
      201,
    );
  }

  const call = new RegExp(
    `^/v1/worker/executions/(${ID})/model-spend/reservations/(${ID})/(settle|uncertain)$`,
  ).exec(path);
  if (call?.[3] === 'settle') {
    return command(
      'model-spend.settle',
      {
        executionId: call[1],
        callId: call[2],
        ...parseSettleModelSpendRequest(body),
        attemptToken: identity.attemptToken,
      },
      200,
    );
  }
  if (call?.[3] === 'uncertain') {
    return command(
      'model-spend.uncertain',
      {
        executionId: call[1],
        callId: call[2],
        ...parseMarkModelSpendUncertainRequest(body),
        attemptToken: identity.attemptToken,
      },
      200,
    );
  }

  const reconcile = new RegExp(
    `^/v1/runs/(${ID})/model-spend/reservations/(${ID})/reconcile$`,
  ).exec(path);
  if (reconcile) {
    return command(
      'model-spend.reconcile',
      {
        runId: reconcile[1],
        callId: reconcile[2],
        ...parseReconcileModelSpendRequest(body),
      },
      200,
    );
  }
  return undefined;
}
