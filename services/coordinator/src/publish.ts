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
    if (process.env['AGENTDB_FAILPOINT'] === 'after_outbox_claim') {
      throw new Error('failpoint');
    }
    let published = 0;
    for (const row of claimed) {
      const payload = row['payload'] as Record<string, unknown> | undefined;
      const queueName = typeof payload?.['queueName'] === 'string' ? payload['queueName'] : '';
      const jobId = typeof payload?.['jobId'] === 'string' ? payload['jobId'] : '';
      const outboxId = typeof row['outboxId'] === 'string' ? row['outboxId'] : '';
      if (!queueName || !jobId || !outboxId) continue;
      await queue.publish({ queue: queueName, jobId, payload });
      if (process.env['AGENTDB_FAILPOINT'] === 'after_queue_publish') {
        throw new Error('failpoint');
      }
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
