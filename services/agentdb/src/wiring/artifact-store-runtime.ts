import {
  createArtifactStoreAdaptersFromSettings,
  createArtifactStoreReadinessProbe,
  type ArtifactStoreAdapterFactories,
  type ObjectStoreReadinessProbe,
} from '@agentdb/artifact-store';
import {
  artifactStoreSettingsFromConfig,
  assertArtifactStoreReady,
  type AgentDbDeploymentConfig,
} from '@agentdb/deployment';

export interface ArtifactStoreRuntime {
  readonly backend: 'filesystem' | 's3';
  readonly adapters: ArtifactStoreAdapterFactories;
  readonly probe: ObjectStoreReadinessProbe;
  /** Refuses startup unless the store is usable (root present and writable, or bucket reachable). */
  assertReady(): Promise<void>;
}

export function buildArtifactStoreRuntime(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
): ArtifactStoreRuntime {
  const settings = artifactStoreSettingsFromConfig(config, env);
  return {
    backend: settings.backend,
    adapters: createArtifactStoreAdaptersFromSettings(settings),
    probe: createArtifactStoreReadinessProbe(settings),
    assertReady: () => assertArtifactStoreReady(settings),
  };
}

/** Readiness check for the probe server: `/ready` returns 503 when the store is unusable. */
export function artifactStoreReadinessCheck(probe: ObjectStoreReadinessProbe): () => Promise<void> {
  return async () => {
    const store = await probe.check();
    if (!store.ready) throw new Error(store.detail ?? 'artifact store unavailable');
  };
}
