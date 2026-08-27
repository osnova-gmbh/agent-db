export interface CoordinatorComposition {
  readonly kind: 'agentdb-coordinator';
  readonly configured: false;
}

/** Empty composition root. Credential and service wiring belong to later tickets. */
export function composeCoordinator(): CoordinatorComposition {
  return { kind: 'agentdb-coordinator', configured: false };
}
