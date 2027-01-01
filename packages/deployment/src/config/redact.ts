import type { AgentDbDeploymentConfig, ConfigValidationIssue, SecretReference } from './types.js';

function redactSecret(reference: SecretReference): SecretReference {
  return {
    envVar: reference.envVar,
    configured: reference.configured,
  };
}

/** Returns a copy of deployment config safe for logs and error messages. */
export function redactDeploymentConfig(config: AgentDbDeploymentConfig): AgentDbDeploymentConfig {
  return {
    ...config,
    api: {
      ...config.api,
      corePassword: redactSecret(config.api.corePassword),
      queuePassword: redactSecret(config.api.queuePassword),
    },
    coordinator: {
      ...config.coordinator,
      corePassword: redactSecret(config.coordinator.corePassword),
      queuePassword: redactSecret(config.coordinator.queuePassword),
    },
    migrator: {
      ...config.migrator,
      password: redactSecret(config.migrator.password),
    },
    verifier: {
      ...config.verifier,
      password: redactSecret(config.verifier.password),
    },
    core: {
      ...config.core,
      password: redactSecret(config.core.password),
    },
    queue: {
      ...config.queue,
      password: redactSecret(config.queue.password),
    },
    workerAuth: {
      ...config.workerAuth,
      credential: redactSecret(config.workerAuth.credential),
    },
    providerCallback: {
      ...config.providerCallback,
      signingSecret: redactSecret(config.providerCallback.signingSecret),
    },
    objectStore: {
      ...config.objectStore,
      accessKey: redactSecret(config.objectStore.accessKey),
      secretKey: redactSecret(config.objectStore.secretKey),
    },
    storageEncryption: {
      ...config.storageEncryption,
      ...(config.storageEncryption.cmkKeyRef !== undefined ? { cmkKeyRef: '[configured]' } : {}),
    },
  };
}

export function formatConfigDiagnostics(
  issues: readonly ConfigValidationIssue[],
): readonly ConfigValidationIssue[] {
  return issues.map((issue) => ({
    path: issue.path,
    code: issue.code,
    message: issue.message,
  }));
}
