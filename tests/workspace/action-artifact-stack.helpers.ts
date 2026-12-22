import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
  type LocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import { createFakeProviderAdapter } from '../../services/coordinator/src/provider.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';

export const SENTINELS = {
  credential: 'SEN-CRED-action-9f3a7c2e1b0d',
  token: 'SEN-TOKEN-action-aa11bb22cc33',
  personal: 'SEN-PII-action-ada-lovelace',
  artifactBody: 'SEN-ARTIFACT-BODY-action-payload',
  thought: 'SEN-COT-action-hidden-reasoning',
};

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export type ActionArtifactStack = QueryWaitStack & {
  store: LocalArtifactStore;
  provider: ReturnType<typeof createFakeProviderAdapter>;
  telemetry: Array<{ name: string; attributes: Record<string, string | number | boolean> }>;
  dispatchPending: () => Promise<number>;
  reconcilePending: () => Promise<number>;
  cleanupOrphans: () => Promise<number>;
  cam: (key: string) => Record<string, string>;
};

export async function startActionArtifactStack(options: {
  project: string;
  port: number;
  adminPort: number;
  isolatedDatabase?: string;
  historicalMigrationCeiling?: 167 | 199 | 200;
  legacyDefaultPoolId?: () => string | undefined;
}): Promise<ActionArtifactStack> {
  const store = createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-action-artifact-')));
  const provider = createFakeProviderAdapter();
  const providers = createProviderRegistry({ test: provider });
  const telemetry: ActionArtifactStack['telemetry'] = [];
  const stack = await startQueryWaitStack({
    ...options,
    queueBacked: true,
    artifacts: createApiTransfer(store),
    telemetry: {
      capability: 'redacted-telemetry',
      record: (name, attributes) => {
        telemetry.push({ name, attributes: { ...attributes } });
      },
    },
  });
  const originalStop = stack.stop;
  // v2 action authority: the agent installation's principal may prepare worker actions
  // (action.execute bound to the installation's policy module, as the worker action route
  // checks), and the separate approver releases them through its action.approve grant
  // (query-wait stack) and the four-plane release check of the 000600 approval trigger.
  // Neither credential receives tenant-wide worker or policy administration.
  if (options.historicalMigrationCeiling === undefined)
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
       VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute',
               '{"moduleKey":"cogit.universal-policy"}'::jsonb)`,
      [stack.ids.tenantA, stack.ids.agent],
    );
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
     VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute', '{}'::jsonb)`,
    [stack.ids.tenantA, stack.ids.ada],
  );
  const extra = await stack.post(
    '/v1/admin/principals/resolve',
    { issuer: 'https://idp.example', subject: 'cam', kind: 'user', displayName: 'Cam' },
    platformHeaders('m4-cam'),
  );
  stack.ids.cam = String(extra.body['principalId']);
  await stack.post(
    '/v1/admin/memberships',
    { tenantId: stack.ids.tenantA, principalId: stack.ids.cam, role: 'member' },
    platformHeaders('m4-cam-mem'),
  );
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
     VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute', '{}'::jsonb)`,
    [stack.ids.tenantA, stack.ids.cam],
  );
  return {
    ...stack,
    store,
    provider,
    telemetry,
    dispatchPending: async () => {
      const { dispatchPendingActions } = await import('../../services/coordinator/src/actions.ts');
      return dispatchPendingActions(stack.actionQueue, providers);
    },
    reconcilePending: async () => {
      const { reconcilePendingActions } = await import('../../services/coordinator/src/actions.ts');
      return reconcilePendingActions(stack.actionQueue, providers);
    },
    cleanupOrphans: async () => {
      const { createCoordinatorCommandPort } = await import(
        '../../packages/database/src/commands/coordinator.ts'
      );
      const commands = createCoordinatorCommandPort({
        query: (text, values) => stack.ownerQuery(text, values),
      });
      const claimed = (await commands.execute({
        name: 'coordinator.artifacts.claim_orphans',
        input: { limit: 20 },
        fence: 'orphan',
      })) as Array<{ handle: string; retentionClaimId: string; auditId: string }>;
      const retention = createCoordinatorRetention(store);
      for (const claim of claimed) await retention.deleteClaimed(claim);
      return claimed.length;
    },
    cam: (key: string) => ({
      authorization: 'Bearer cam',
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': key,
    }),
    stop: originalStop,
  };
}

export { createApiTransfer };
