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
import type { PoolHandle, RuntimePools } from '@agentdb/platform-runtime';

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

/**
 * Pools handed to the probe server so that `/ready` also covers the artifact store.
 * The probe server runs its queue check under its readiness timeout, so an artifact
 * root that becomes unusable or an unreachable bucket turns `/ready` into 503.
 */
export function probePoolsWithArtifactStore(
  pools: Pick<RuntimePools, 'core' | 'queue'>,
  probe: ObjectStoreReadinessProbe,
): Pick<RuntimePools, 'core' | 'queue'> {
  const queue = pools.queue;
  const gatedQueue: PoolHandle = {
    connect: queue.connect.bind(queue) as PoolHandle['connect'],
    end: queue.end.bind(queue) as PoolHandle['end'],
    async query(queryText: string) {
      const store = await probe.check();
      if (!store.ready) throw new Error(store.detail ?? 'artifact store unavailable');
      return queue.query(queryText);
    },
  };
  return { core: pools.core, queue: gatedQueue };
}
