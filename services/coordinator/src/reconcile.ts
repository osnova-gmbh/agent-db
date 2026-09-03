import { randomUUID } from 'node:crypto';
import type { CoordinatorCommandPort, CoordinatorQueuePort } from '@agentdb/application';

export async function reconcileQueueDispatches(
  commands: CoordinatorCommandPort,
  queue: CoordinatorQueuePort,
): Promise<number> {
  try {
    await queue.reconcile();
    const listed = (await commands.execute({
      name: 'coordinator.dispatches.list',
      input: {},
      fence: 'reconcile',
    })) as Array<{ dispatchId: string; jobId: string; lifecycle: string }>;
    const jobs = (await commands.execute({
      name: 'coordinator.dispatches.job_counts',
      input: {},
      fence: 'reconcile',
    })) as Array<{ jobId: string; liveJobCount: number }>;
    const counts = new Map(jobs.map((row) => [row.jobId, row.liveJobCount]));
    let replaced = 0;
    for (const dispatch of listed) {
      const live = counts.get(dispatch.jobId) ?? 0;
      await commands.execute({
        name: 'coordinator.dispatches.observe',
        input: { dispatchId: dispatch.dispatchId, liveJobCount: live },
        fence: 'reconcile',
      });
      if (live === 0 || live > 1) {
        await commands.execute({
          name: 'coordinator.dispatches.replace',
          input: { dispatchId: dispatch.dispatchId, replacementId: randomUUID() },
          fence: 'reconcile',
        });
        replaced += 1;
      }
    }
    return replaced;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'queue reconcile failed');
  }
}
