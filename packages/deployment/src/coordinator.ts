import { bootRuntimeServiceShell } from '@agentdb/platform-runtime';

/** Starts the existing coordinator process shell and keeps it alive until shutdown. */
export async function runCoordinator(): Promise<void> {
  await bootRuntimeServiceShell('coordinator', { hold: true });
}
