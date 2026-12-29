import type { AgentDbDeploymentConfig } from '../config/types.js';
import { readEnv } from '../config/parse.js';

export function secretValue(env: NodeJS.ProcessEnv, envVar: string): string {
  const value = readEnv(env, envVar);
  if (!value) {
    throw new Error(`missing required secret environment variable ${envVar}`);
  }
  return value;
}

export function runtimeEnvFromConfig(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...env };
  merged['AGENTDB_DEPLOYMENT_MODE'] = config.mode;
  merged['AGENTDB_PG_HOST'] = config.core.host;
  merged['POSTGRES_HOST_PORT'] = String(config.core.port);
  merged['POSTGRES_DB'] = config.core.database;
  merged['AGENTDB_ARTIFACT_STORE'] = config.artifactStore.backend;
  if (config.artifactStore.backend === 'filesystem') {
    merged['AGENTDB_ARTIFACT_ROOT'] = config.artifactStore.root;
  } else {
    delete merged['AGENTDB_ARTIFACT_ROOT'];
  }
  if (config.extensionProfiles.length > 0) {
    merged['AGENTDB_EXTENSION_PROFILES'] = config.extensionProfiles.join(',');
  } else {
    delete merged['AGENTDB_EXTENSION_PROFILES'];
  }
  const secrets: Array<[string, { envVar: string; configured: boolean }]> = [
    ['AGENTDB_PASSWORD_agentdb_migrator', config.migrator.password],
    ['AGENTDB_PASSWORD_agentdb_queue_migrator', config.queue.password],
  ];
  if (config.artifactStore.backend === 's3') {
    secrets.push(
      ['AGENTDB_OBJECT_STORE_ACCESS_KEY', config.objectStore.accessKey],
      ['AGENTDB_OBJECT_STORE_SECRET_KEY', config.objectStore.secretKey],
    );
  }
  for (const [key, reference] of secrets) {
    if (reference.configured) {
      merged[key] = secretValue(env, reference.envVar);
    }
  }
  return merged;
}
