import { bootServiceShell } from '@agentdb/platform-runtime';

/** Start the coordinator process shell and retain it until a supported stop signal. */
export async function runCoordinator(): Promise<void> {
  await bootServiceShell('coordinator', { hold: true });
}
