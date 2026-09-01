import { bootApiShell } from '@agentdb/platform-runtime';

/** Start the existing API process shell and keep it alive until termination. */
export async function runApi(): Promise<void> {
  await bootApiShell({ hold: true });
}
