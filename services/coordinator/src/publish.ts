import type { CoordinatorCommandPort, CoordinatorQueuePort } from '@agentdb/application';

export async function publishPendingOutbox(
  commands: CoordinatorCommandPort,
  queue: CoordinatorQueuePort,
): Promise<number> {
  try {
    const claimed = (await commands.execute({
      name: 'coordinator.outbox.claim',
      input: { limit: 20 },
      fence: 'm2',
    })) as Array<Record<string, unknown>>;
    let published = 0;
    for (const row of claimed) {
      const payload = row['payload'] as Record<string, unknown> | undefined;
      const queueName = typeof payload?.['queueName'] === 'string' ? payload['queueName'] : '';
      const jobId = typeof payload?.['jobId'] === 'string' ? payload['jobId'] : '';
      const outboxId = typeof row['outboxId'] === 'string' ? row['outboxId'] : '';
      if (!queueName || !jobId || !outboxId) continue;
      await queue.publish({ queue: queueName, jobId, payload });
      await commands.execute({
        name: 'coordinator.outbox.finish',
        input: { outboxId },
        fence: 'm2',
      });
      published += 1;
    }
    return published;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'outbox publish failed');
  }
}
