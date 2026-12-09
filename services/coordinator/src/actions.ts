import type {
  CoordinatorActionClaim,
  CoordinatorActionQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import type { ProviderDispatchRequest } from './provider.js';
import type { ProviderRegistry } from './provider-registry.js';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';
import { withActionHeartbeat } from './action-heartbeat.js';

function requestFrom(row: CoordinatorActionClaim): ProviderDispatchRequest {
  return {
    attemptId: row.attemptId,
    ...(row.dispatchToken ? { dispatchToken: row.dispatchToken } : {}),
    provider: row.provider,
    operation: row.operation,
    credentialAccount: row.credentialAccount,
    idempotencyKey: row.idempotencyKey,
    inputSha256: row.inputSha256,
  };
}

/**
 * A delivery whose lease was lost or whose settlement failed is not settled here.
 * If its pg-boss job is already dead, close the attempt so its provider-resource
 * lock does not outlive it; a live job is left to its own expiry or redelivery.
 */
async function releaseOnFailure<T>(
  queue: CoordinatorActionQueuePort,
  claim: CoordinatorActionClaim,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    await queue.releaseIfDead(claim).catch(() => undefined);
    throw error;
  }
}

export async function dispatchPendingActions(
  queue: CoordinatorActionQueuePort | undefined,
  providers: ProviderRegistry,
  telemetry?: TelemetryPort,
): Promise<number> {
  if (!queue) return 0;
  let processed = 0;
  for (let index = 0; index < 10; index += 1) {
    const row = await queue.claim('dispatch');
    if (!row) break;
    processed += 1;
    const request = requestFrom(row);
    await releaseOnFailure(queue, row, async () => {
      let lifecycle = 'failed';
      const adapter = providers.resolve(request.provider);
      if (!adapter) {
        recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
          provider: request.provider,
          reason: 'unregistered',
        });
        lifecycle = 'failed';
      } else {
        lifecycle = await withActionHeartbeat(queue, row, async () => {
          try {
            const result = await adapter.dispatch(request);
            if (result.status !== 'timeout') return result.status;
            recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
              provider: request.provider,
              reason: 'timeout',
            });
          } catch {
            recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
              provider: request.provider,
              reason: 'error',
            });
          }
          return 'unknown';
        });
      }
      await queue.settle(row, 'dispatch', lifecycle);
    });
  }
  return processed;
}

export async function reconcilePendingActions(
  queue: CoordinatorActionQueuePort | undefined,
  providers: ProviderRegistry,
  telemetry?: TelemetryPort,
): Promise<number> {
  if (!queue) return 0;
  let processed = 0;
  for (let index = 0; index < 10; index += 1) {
    const row = await queue.claim('reconcile');
    if (!row) break;
    processed += 1;
    const request = requestFrom(row);
    const outcome = await releaseOnFailure(queue, row, async () => {
      let result: 'applied' | 'not_applied' | 'unknown' = 'unknown';
      const adapter = providers.resolve(request.provider);
      if (adapter) {
        result = await withActionHeartbeat(queue, row, async () => {
          try {
            return await adapter.lookupStatus(request);
          } catch {
            return 'unknown';
          }
        });
      }
      await queue.settle(row, 'reconcile', result);
      return result;
    });
    recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.actionReconciliation, {
      provider: request.provider,
      outcome,
    });
  }
  return processed;
}
