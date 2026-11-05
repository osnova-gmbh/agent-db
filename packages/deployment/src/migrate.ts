import type { AgentDbDeploymentConfig } from './config/load.js';
import { type CompositionResult } from './composition.js';
import { runDeploymentMigrate } from './wiring/migrate-run.js';
import type { DatabaseNameCheck } from './wiring/database-setup.js';

export interface ConfiguredMigratorComposition {
  readonly state: 'configured';
  readonly command: 'migrate';
  readonly config: AgentDbDeploymentConfig;
  readonly run: () => Promise<DatabaseNameCheck | void>;
}

export type MigratorComposition = CompositionResult<ConfiguredMigratorComposition>;

export interface ComposeMigratorInput {
  readonly config?: AgentDbDeploymentConfig;
}

/** Composition root for the migrate command. */
export function composeMigrator(input: ComposeMigratorInput = {}): MigratorComposition {
  if (!input.config) {
    return {
      state: 'unconfigured',
      diagnostics: [
        {
          path: 'config',
          code: 'missing-required',
          message: 'deployment configuration is required before migrate composition',
        },
      ],
    };
  }
  return {
    state: 'configured',
    command: 'migrate',
    config: input.config,
    run: () => runDeploymentMigrate(input.config!),
  };
}
