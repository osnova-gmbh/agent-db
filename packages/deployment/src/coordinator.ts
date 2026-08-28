import { bootCoordinatorShell } from '@agentdb/coordinator';

export type CoordinatorComposition = () => Promise<() => void>;

/** Deployment-owned adapter for the reusable coordinator process shell. */
export function composeCoordinator(
  boot: CoordinatorComposition = () => bootCoordinatorShell({ hold: true }),
): CoordinatorComposition {
  return boot;
}
