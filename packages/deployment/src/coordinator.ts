import type { StructuredLoggingPort } from '@agentdb/application';
import type { AgentDbDeploymentConfig } from './config/load.js';
import {
  type CompositionDiagnostic,
  type CompositionResult,
  unconfiguredComposition,
} from './composition.js';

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

const PENDING_WIRING: CompositionDiagnostic = {
  path: 'wiring',
  code: 'pending-implementation',
  message: 'production coordinator process wiring is not yet implemented',
};

/** Composition root for the coordinator process. Returns unconfigured until wiring lands. */
export function composeCoordinator(input: ComposeCoordinatorInput = {}): CoordinatorComposition {
  if (!input.config) {
    return unconfiguredComposition([
      {
        path: 'config',
        code: 'missing-required',
        message: 'deployment configuration is required before coordinator composition',
      },
    ]);
  }
  return unconfiguredComposition([PENDING_WIRING]);
}
