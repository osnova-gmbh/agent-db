import { bootApiShell } from '@agentdb/api';

export interface ApiComposition {
  readonly kind: 'agentdb-api';
  readonly configured: false;
}

/** Empty composition root retained for import-smoke and later credential wiring. */
export function composeApi(): ApiComposition {
  return { kind: 'agentdb-api', configured: false };
}

/** Start the existing API process shell and retain it until a supported stop signal. */
export async function runApi(): Promise<void> {
  await bootApiShell({ hold: true });
}
