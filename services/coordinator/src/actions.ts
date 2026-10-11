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
    let outcome: 'applied' | 'not_applied' | 'unknown' = 'unknown';
    const adapter = providers.resolve(request.provider);
    if (!adapter) {
      outcome = 'unknown';
    } else {
      outcome = await withActionHeartbeat(queue, row, async () => {
        try {
          return await adapter.lookupStatus(request);
        } catch {
          return 'unknown';
        }
      });
    }
    await queue.settle(row, 'reconcile', outcome);
    recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.actionReconciliation, {
      provider: request.provider,
      outcome,
    });
  }
  return processed;
}
