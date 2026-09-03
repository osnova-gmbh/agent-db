import type { StructuredLoggingPort } from '@agentdb/application';
import type { AgentDbDeploymentConfig } from './config/load.js';
import { type CompositionResult } from './composition.js';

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

/** Composition root for the API process. */
export function composeApi(input: ComposeApiInput = {}): ApiComposition {
  if (!input.config) {
    return {
      state: 'unconfigured',
      diagnostics: [
        {
          path: 'config',
          code: 'missing-required',
          message: 'deployment configuration is required before API composition',
        },
      ],
    };
  }
  return {
    state: 'configured',
    kind: 'agentdb-api',
    config: input.config,
    logging: input.logging,
  };
}
