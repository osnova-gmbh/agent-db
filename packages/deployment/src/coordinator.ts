import { bootCoordinatorShell } from '@agentdb/platform-runtime';

/** Start the existing coordinator process shell and keep it alive until termination. */
export async function runCoordinator(): Promise<void> {
  await bootCoordinatorShell({ hold: true });
}
