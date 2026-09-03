import type { ConfigValidationIssue } from './types.js';

export const TEST_ONLY_OIDC_ISSUERS = ['agentdb.local'] as const;

export function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  if (value === undefined || value === '') return undefined;
  return value;
}

export function requireEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  path: string,
  issues: ConfigValidationIssue[],
): string | undefined {
  const value = readEnv(env, key);
  if (!value) {
    issues.push({
      path,
      code: 'missing-required',
      message: `missing required environment variable ${key}`,
    });
  }
  return value;
}

export function parsePort(
  raw: string | undefined,
  path: string,
  issues: ConfigValidationIssue[],
): number | undefined {
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) {
    issues.push({ path, code: 'invalid-port', message: `port must be an integer: ${raw}` });
    return undefined;
  }
  const port = Number(raw);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    issues.push({
      path,
      code: 'invalid-port',
      message: `port must be between 1 and 65535: ${raw}`,
    });
    return undefined;
  }
  return port;
}

export function parsePositiveInt(
  raw: string | undefined,
  path: string,
  issues: ConfigValidationIssue[],
): number | undefined {
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) {
    issues.push({ path, code: 'invalid-integer', message: `expected a positive integer: ${raw}` });
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    issues.push({ path, code: 'invalid-integer', message: `expected a positive integer: ${raw}` });
    return undefined;
  }
  return value;
}

export function parseCsv(raw: string | undefined): readonly string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function secretReference(
  env: NodeJS.ProcessEnv,
  key: string,
): {
  readonly envVar: string;
  readonly configured: boolean;
} {
  return { envVar: key, configured: readEnv(env, key) !== undefined };
}

export function parseDeploymentMode(
  raw: string | undefined,
  path: string,
  issues: ConfigValidationIssue[],
): 'production' | 'test' | undefined {
  if (!raw) {
    issues.push({
      path,
      code: 'missing-required',
      message: 'AGENTDB_DEPLOYMENT_MODE is required',
    });
    return undefined;
  }
  if (raw !== 'production' && raw !== 'test') {
    issues.push({
      path,
      code: 'invalid-mode',
      message: 'AGENTDB_DEPLOYMENT_MODE must be production or test',
    });
    return undefined;
  }
  return raw;
}

export function parseRecoveryMode(
  raw: string | undefined,
  path: string,
  issues: ConfigValidationIssue[],
): 'active' | 'freeze' | undefined {
  const value = raw ?? 'active';
  if (value !== 'active' && value !== 'freeze') {
    issues.push({
      path,
      code: 'invalid-recovery-mode',
      message: 'AGENTDB_RECOVERY_MODE must be active or freeze',
    });
    return undefined;
  }
  return value;
}

export function parseTelemetryExporter(
  raw: string | undefined,
  path: string,
  issues: ConfigValidationIssue[],
): 'none' | 'otlp' | 'prometheus' | undefined {
  const value = raw ?? 'none';
  if (value !== 'none' && value !== 'otlp' && value !== 'prometheus') {
    issues.push({
      path,
      code: 'invalid-exporter',
      message: 'AGENTDB_TELEMETRY_EXPORTER must be none, otlp, or prometheus',
    });
    return undefined;
  }
  return value;
}

export function rejectTestIdentityInProduction(
  mode: 'production' | 'test' | undefined,
  issuer: string | undefined,
  issues: ConfigValidationIssue[],
): void {
  if (mode !== 'production' || !issuer) return;
  if ((TEST_ONLY_OIDC_ISSUERS as readonly string[]).includes(issuer)) {
    issues.push({
      path: 'oidc.issuer',
      code: 'test-identity-in-production',
      message: `test-only OIDC issuer ${issuer} is forbidden in production mode`,
    });
  }
}
