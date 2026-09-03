import type { AgentDbDeploymentConfig } from './config/load.js';
import {
  type CompositionDiagnostic,
  type CompositionResult,
  unconfiguredComposition,
} from './composition.js';

export interface ConfiguredMigratorComposition {
  readonly state: 'configured';
  readonly command: 'migrate';
  readonly config: AgentDbDeploymentConfig;
}

export type MigratorComposition = CompositionResult<ConfiguredMigratorComposition>;

export interface ComposeMigratorInput {
  readonly config?: AgentDbDeploymentConfig;
}

const PENDING_WIRING: CompositionDiagnostic = {
  path: 'wiring',
  code: 'pending-implementation',
  message: 'production migrate command wiring is not yet implemented',
};

/** Composition root for the migrate command. Returns unconfigured until wiring lands. */
export function composeMigrator(input: ComposeMigratorInput = {}): MigratorComposition {
  if (!input.config) {
    return unconfiguredComposition([
      {
        path: 'config',
        code: 'missing-required',
        message: 'deployment configuration is required before migrate composition',
      },
    ]);
  }
  return unconfiguredComposition([PENDING_WIRING]);
}
