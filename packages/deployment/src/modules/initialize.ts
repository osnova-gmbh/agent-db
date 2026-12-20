import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { PLATFORM_POLICY_CATALOGUE_TENANT_ID } from '@agentdb/db-core';
import { MODULE_KEY, ModuleContractError } from '@agentdb/module-kit';
import {
  moduleSession,
  transaction,
  transactionInstallLock,
  record,
  uuid,
  type ModuleLockOptions,
} from './session.js';
export interface ApplicationBinding {
  applicationKey: string;
  bindingId: string;
  tenantId: string;
  workspaceId: string;
  operatorPrincipalId: string;
  revision: number;
  status: 'active';
  schemaName: string;
}
export async function initializeApplication(
  config: pg.ClientConfig,
  value: unknown,
  options: ModuleLockOptions = {},
): Promise<ApplicationBinding> {
  const p = record(
    value,
    ['applicationKey', 'mode', 'tenantId', 'operatorPrincipalId', 'slug', 'displayName'],
    ['applicationKey', 'mode', 'operatorPrincipalId'],
  );
  const applicationKey = String(p['applicationKey']);
  const operator = uuid(p['operatorPrincipalId']);
  if (
    typeof p['applicationKey'] !== 'string' ||
    !MODULE_KEY.test(applicationKey) ||
    typeof p['mode'] !== 'string' ||
    !['create', 'attach'].includes(p['mode']) ||
    (p['mode'] === 'attach' && !p['tenantId']) ||
    (p['mode'] === 'create' && p['tenantId'])
  )
    throw new ModuleContractError('application binding intent');
  if (p['mode'] === 'attach' && p['tenantId'] === PLATFORM_POLICY_CATALOGUE_TENANT_ID)
    throw new ModuleContractError('internal catalogue tenant cannot bind an application');
  if (
    (p['slug'] !== undefined &&
      (typeof p['slug'] !== 'string' || !/^[a-z][a-z0-9-]{1,62}$/.test(p['slug']))) ||
    (p['displayName'] !== undefined &&
      (typeof p['displayName'] !== 'string' ||
        p['displayName'].length < 1 ||
        p['displayName'].length > 128))
  )
    throw new ModuleContractError('application display identity');
  return moduleSession(
    config,
    (client, deadlineAt, restoreStatementTimeoutMs) =>
      transaction(client, options.principalId, async () => {
        await transactionInstallLock(client, applicationKey, deadlineAt, restoreStatementTimeoutMs);
        const prior = await client.query(
          'SELECT b.*,s.schema_name,t.lifecycle FROM core.application_bindings b JOIN core.tenant_domain_schemas s USING(tenant_id) JOIN core.tenants t USING(tenant_id) WHERE application_key=$1',
          [applicationKey],
        );
        if (prior.rows[0]) {
          const row = prior.rows[0];
          if (row.tenant_id === PLATFORM_POLICY_CATALOGUE_TENANT_ID)
            throw new ModuleContractError('internal catalogue tenant cannot bind an application');
          if (
            row.operator_principal_id !== operator ||
            (p['mode'] === 'attach' && row.tenant_id !== p['tenantId']) ||
            row.lifecycle !== 'active'
          )
            throw new ModuleContractError('binding identity or lifecycle');
          await validateOperatorScope(client, operator, String(row.tenant_id));
          return binding(row);
        }
        await validateOperatorScope(
          client,
          operator,
          p['tenantId'] === undefined ? null : uuid(p['tenantId']),
        );
        let tenantId: string;
        let workspaceId: string;
        if (p['mode'] === 'attach') {
          tenantId = uuid(p['tenantId']);
          const rows = await client.query(
            'SELECT w.workspace_id FROM core.workspaces w JOIN core.tenants t USING(tenant_id) WHERE w.tenant_id=$1 AND w.is_default AND w.lifecycle=$2 AND t.lifecycle=$2',
            [tenantId, 'active'],
          );
          if (rows.rowCount !== 1) throw new ModuleContractError('attached tenant unavailable');
          workspaceId = String(rows.rows[0].workspace_id);
        } else {
          const populated = await client.query(
            "SELECT 1 FROM core.tenants WHERE lifecycle<>'deleted' AND tenant_id<>$1::uuid LIMIT 1",
            [PLATFORM_POLICY_CATALOGUE_TENANT_ID],
          );
          if (populated.rowCount) throw new Error('tenant_selection_required');
          tenantId = randomUUID();
          workspaceId = randomUUID();
          const hash = createHash('sha256').update(applicationKey).digest();
          const slug =
            typeof p['slug'] === 'string'
              ? p['slug']
              : applicationKey.replace(/[._]/g, '-').slice(0, 63);
          const display = typeof p['displayName'] === 'string' ? p['displayName'] : applicationKey;
          await client.query('SELECT core.cmd_create_tenant($1,$2,$3,$4,$5,$6)', [
            tenantId,
            workspaceId,
            slug,
            display,
            `application:${applicationKey}`,
            hash,
          ]);
          await client.query(
            "SELECT core.cmd_transition_tenant($1,1,'active','tenant.activated',$2,$3)",
            [tenantId, `application:activate:${applicationKey}`, hash],
          );
        }
        const hash = createHash('sha256').update(`${applicationKey}:${operator}`).digest();
        if (
          !(
            await client.query(
              'SELECT 1 FROM core.memberships WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())',
              [tenantId, operator],
            )
          ).rowCount
        )
          await client.query(
            "SELECT core.cmd_create_membership($1,$2,$3,$4,'tenant_admin',$5,$6)",
            [
              tenantId,
              randomUUID(),
              operator,
              workspaceId,
              `application:member:${applicationKey}`,
              hash,
            ],
          );
        const schemaName = `tenant_t_${tenantId.replaceAll('-', '')}`;
        await client.query(
          'INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [tenantId, schemaName],
        );
        await client.query(
          `CREATE SCHEMA IF NOT EXISTS "${schemaName}" AUTHORIZATION agentdb_owner`,
        );
        await client.query(
          `REVOKE ALL ON SCHEMA "${schemaName}" FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator`,
        );
        const inserted = await client.query(
          'INSERT INTO core.application_bindings(application_key,tenant_id,workspace_id,operator_principal_id) VALUES($1,$2,$3,$4) RETURNING *',
          [applicationKey, tenantId, workspaceId, operator],
        );
        await client.query(
          "SELECT core.append_event($1,$2,'application.bound',$3,NULL,NULL,core.tenant_audit_stream_id($1),$4,NULL,NULL)",
          [
            tenantId,
            randomUUID(),
            {
              applicationKey,
              bindingId: inserted.rows[0].binding_id,
              workspaceId,
              operatorPrincipalId: operator,
              revision: 1,
            },
            `application-bound:${applicationKey}`,
          ],
        );
        return binding({ ...inserted.rows[0], schema_name: schemaName });
      }),
    options,
  );
}
async function validateOperatorScope(
  client: pg.Client,
  operator: string,
  tenantId: string | null,
): Promise<void> {
  if (
    !(
      await client.query(
        "SELECT 1 FROM core.principals WHERE principal_id=$1 AND status='active'",
        [operator],
      )
    ).rowCount
  )
    throw new ModuleContractError('operator principal unavailable');
  const memberships = await client.query(
    'SELECT tenant_id FROM core.memberships WHERE principal_id=$1 AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())',
    [operator],
  );
  if (Number(memberships.rowCount) > 1 || memberships.rows.some((r) => r.tenant_id !== tenantId))
    throw new ModuleContractError('operator tenant ambiguity');
}
function binding(row: Record<string, unknown>): ApplicationBinding {
  return {
    applicationKey: String(row['application_key']),
    bindingId: String(row['binding_id']),
    tenantId: String(row['tenant_id']),
    workspaceId: String(row['workspace_id']),
    operatorPrincipalId: String(row['operator_principal_id']),
    revision: Number(row['revision']),
    status: 'active',
    schemaName: String(row['schema_name']),
  };
}
