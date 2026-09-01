import { bootRuntimeServiceShell } from '@agentdb/platform-runtime';

/** Starts the existing API process shell and keeps it alive until shutdown. */
export async function runApi(): Promise<void> {
  await bootRuntimeServiceShell('api', { hold: true });
}
