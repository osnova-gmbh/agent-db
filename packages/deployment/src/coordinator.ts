import type { StructuredLoggingPort } from '@agentdb/application';
import type { AgentDbDeploymentConfig } from './config/load.js';
import { type CompositionResult } from './composition.js';

export interface ConfiguredCoordinatorComposition {
  readonly state: 'configured';
  readonly kind: 'agentdb-coordinator';
  readonly config: AgentDbDeploymentConfig;
  readonly logging: StructuredLoggingPort | undefined;
}

export type CoordinatorComposition = CompositionResult<ConfiguredCoordinatorComposition>;

export interface ComposeCoordinatorInput {
  readonly config?: AgentDbDeploymentConfig;
  readonly logging?: StructuredLoggingPort;
}

/** Composition root for the coordinator process. */
export function composeCoordinator(input: ComposeCoordinatorInput = {}): CoordinatorComposition {
  if (!input.config) {
    return {
      state: 'unconfigured',
      diagnostics: [
        {
          path: 'config',
          code: 'missing-required',
          message: 'deployment configuration is required before coordinator composition',
        },
      ],
    };
  }
  return {
    state: 'configured',
    kind: 'agentdb-coordinator',
    config: input.config,
    logging: input.logging,
  };
}
