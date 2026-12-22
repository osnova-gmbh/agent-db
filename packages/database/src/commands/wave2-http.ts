import type { ClientConfig } from 'pg';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { dispatchBusinessRuleCommand } from './business-rules.js';
import { dispatchGovernanceHookCommand, getGovernanceDecision } from './governance-hooks.js';
import { dispatchInstallationControlCommand } from './installation-control.js';
import {
  applyTenantModule,
  listTenantModules,
  type ApplyTenantModuleInput,
  type WithMigratorClient,
} from './module-control.js';

/**
 * Wave 2 HTTP command/query adapters (W2-INT): module control plane, model prices, installation
 * successor, six lifecycle governance hooks, governance decisions and business rules.
 * Tenant scope comes from the transaction GUCs already pinned by the unit of work.
 */
export type ModuleControlRuntime =
  | { apply(input: ApplyTenantModuleInput): Promise<unknown> }
  | {
      /** Owner-role migrator session runner; credentials stay server-side. */
      readonly withMigrator: WithMigratorClient;
      readonly config: ClientConfig;
    };

export interface Wave2CommandOptions {
  readonly moduleControl?: ModuleControlRuntime;
}

function withoutIdempotency(input: Record<string, unknown>): Record<string, unknown> {
  const { idempotencyKey: _ignored, ...payload } = input;
  void _ignored;
  return payload;
}

export function dispatchWave2Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  options: Wave2CommandOptions = {},
): Promise<unknown> | undefined {
  const payload = withoutIdempotency(input);
  if (name === 'admin.modules.apply') {
    const runtime = options.moduleControl;
    if (!runtime) {
      return Promise.reject(
        new CommandError('capability_not_installed', 'module control plane is not configured'),
      );
    }
    if ('apply' in runtime) return runtime.apply(payload as unknown as ApplyTenantModuleInput);
    return applyTenantModule(
      runtime.withMigrator,
      runtime.config,
      payload as unknown as ApplyTenantModuleInput,
    );
  }
  if (name === 'admin.installations.successor') {
    // The successor command replays on its idempotency key, so the key goes through.
    return resolveInstallationTenant(client, payload).then((tenantId) =>
      dispatchInstallationControlCommand(client, name, { ...input, tenantId }),
    );
  }
  return (
    dispatchInstallationControlCommand(client, name, payload) ??
    dispatchGovernanceHookCommand(client, name, payload) ??
    (name === 'businessRules.active'
      ? undefined
      : dispatchBusinessRuleCommand(client, name, payload))
  );
}

async function resolveInstallationTenant(
  client: SqlClient,
  payload: Record<string, unknown>,
): Promise<string> {
  const installationId = payload['installationId'];
  if (typeof installationId !== 'string')
    throw new CommandError('validation_failed', 'installationId');
  const row = await queryOne<{ tenant_id: string }>(
    client,
    'SELECT tenant_id FROM core.agent_installations WHERE installation_id = $1::uuid',
    [installationId],
  );
  if (!row) throw new CommandError('not_found', 'installation');
  return row.tenant_id;
}

export function dispatchWave2Query(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (name === 'admin.modules.list') {
    return listTenantModules(client, input as { tenantId: string });
  }
  if (name === 'governance.decision.get') {
    return getGovernanceDecision(client, { decisionId: String(input['decisionId']) });
  }
  if (name === 'businessRules.active') {
    return dispatchBusinessRuleCommand(client, name, withoutIdempotency(input));
  }
  return undefined;
}
