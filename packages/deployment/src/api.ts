import { bootServiceShell } from '@agentdb/platform-runtime';

/** Start the API process shell and retain it until a supported stop signal. */
export async function runApi(): Promise<void> {
  await bootServiceShell('api', { hold: true });
}
