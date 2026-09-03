import type {
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';

export async function publishPendingOutbox(
  commands: CoordinatorCommandPort,
  queue: CoordinatorQueuePort,
  telemetry?: TelemetryPort,
  instanceId = 'coordinator',
): Promise<number> {
  const claimed = (await commands.execute({
    name: 'coordinator.outbox.claim',
    input: { limit: 20, claimedBy: instanceId },
    fence: 'outbox',
  })) as Array<Record<string, unknown>>;
  if (process.env['AGENTDB_FAILPOINT'] === 'after_outbox_claim') {
    throw new Error('failpoint');
  }
  let published = 0;
  for (const row of claimed) {
    const payload = row['payload'] as Record<string, unknown> | undefined;
    const queueName = typeof payload?.['queueName'] === 'string' ? payload['queueName'] : '';
    const jobId = typeof payload?.['jobId'] === 'string' ? payload['jobId'] : '';
    const outboxId = typeof row['outboxId'] === 'string' ? row['outboxId'] : '';
    const generation = typeof row['generation'] === 'number' ? row['generation'] : undefined;
    if (!queueName || !jobId || !outboxId) continue;
    try {
      await queue.publish({ queue: queueName, jobId, payload });
      if (process.env['AGENTDB_FAILPOINT'] === 'after_queue_publish') {
        throw new Error('failpoint');
      }
      await commands.execute({
        name: 'coordinator.outbox.finish',
        input: { outboxId, generation },
        fence: 'outbox',
      });
      published += 1;
      recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.outboxBacklog, { published: 1 });
    } catch (error) {
      recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.outboxRetries, { outboxId });
      throw new Error(error instanceof Error ? error.message : 'outbox publish failed');
    }
  }
  return published;
}
