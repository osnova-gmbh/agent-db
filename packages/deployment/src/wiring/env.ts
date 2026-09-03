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
  const secrets: Array<[string, { envVar: string; configured: boolean }]> = [
    ['AGENTDB_PASSWORD_agentdb_migrator', config.migrator.password],
    ['AGENTDB_PASSWORD_agentdb_queue_migrator', config.queue.password],
    ['AGENTDB_OBJECT_STORE_ACCESS_KEY', config.objectStore.accessKey],
    ['AGENTDB_OBJECT_STORE_SECRET_KEY', config.objectStore.secretKey],
  ];
  for (const [key, reference] of secrets) {
    if (reference.configured) {
      merged[key] = secretValue(env, reference.envVar);
    }
  }
  return merged;
}
