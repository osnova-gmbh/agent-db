import { bootApiShell } from '@agentdb/api';

export type ApiComposition = () => Promise<() => void>;

/** Deployment-owned adapter for the reusable API process shell. */
export function composeApi(
  boot: ApiComposition = () => bootApiShell({ hold: true }),
): ApiComposition {
  return boot;
}
