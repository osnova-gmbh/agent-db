export const COORDINATOR_METRICS = {
  outboxBacklog: 'outbox.backlog',
  outboxRetries: 'outbox.retries',
  queueClaim: 'queue.claim',
  staleAttempt: 'attempt.stale',
  unknownAction: 'action.unknown',
  actionReconciliation: 'action.reconciliation',
  componentDrift: 'compatibility.component_drift',
} as const;

function record(
  telemetry:
    | {
        record(name: string, attributes: Readonly<Record<string, string | number | boolean>>): void;
      }
    | undefined,
  name: string,
  attributes: Readonly<Record<string, string | number | boolean>> = {},
): void {
  telemetry?.record(name, attributes);
}

export { record as recordCoordinatorMetric };
