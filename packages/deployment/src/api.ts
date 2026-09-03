import type { StructuredLoggingPort } from '@agentdb/application';
import type { AgentDbDeploymentConfig } from './config/load.js';
import {
  type CompositionDiagnostic,
  type CompositionResult,
  unconfiguredComposition,
} from './composition.js';

export interface ConfiguredApiComposition {
  readonly state: 'configured';
  readonly kind: 'agentdb-api';
  readonly config: AgentDbDeploymentConfig;
  readonly logging: StructuredLoggingPort | undefined;
}

export type ApiComposition = CompositionResult<ConfiguredApiComposition>;

export interface ComposeApiInput {
  readonly config?: AgentDbDeploymentConfig;
  readonly logging?: StructuredLoggingPort;
}

const PENDING_WIRING: CompositionDiagnostic = {
  path: 'wiring',
  code: 'pending-implementation',
  message: 'production API process wiring is not yet implemented',
};

/** Composition root for the API process. Returns unconfigured until wiring lands. */
export function composeApi(input: ComposeApiInput = {}): ApiComposition {
  if (!input.config) {
    return unconfiguredComposition([
      {
        path: 'config',
        code: 'missing-required',
        message: 'deployment configuration is required before API composition',
      },
    ]);
  }
  return unconfiguredComposition([PENDING_WIRING]);
}
