import { bootCoordinatorShell } from '@agentdb/coordinator';

export interface CoordinatorComposition {
  readonly kind: 'agentdb-coordinator';
  readonly configured: false;
}

/** Empty composition root retained for import-smoke and later credential wiring. */
export function composeCoordinator(): CoordinatorComposition {
  return { kind: 'agentdb-coordinator', configured: false };
}

/** Start the existing coordinator process shell and retain it until a supported stop signal. */
export async function runCoordinator(): Promise<void> {
  await bootCoordinatorShell({ hold: true });
}
