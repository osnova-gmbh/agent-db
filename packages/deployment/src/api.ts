export interface ApiComposition {
  readonly kind: 'agentdb-api';
  readonly configured: false;
}

/** Empty composition root. Credential and service wiring belong to later tickets. */
export function composeApi(): ApiComposition {
  return { kind: 'agentdb-api', configured: false };
}
