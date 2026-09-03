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
import { startM3Stack, type M3Stack } from './m3-helpers.ts';

export const SENTINELS = {
  credential: 'SEN-CRED-m4-9f3a7c2e1b0d',
  token: 'SEN-TOKEN-m4-aa11bb22cc33',
  personal: 'SEN-PII-m4-ada-lovelace',
  artifactBody: 'SEN-ARTIFACT-BODY-m4-payload',
  thought: 'SEN-COT-m4-hidden-reasoning',
};

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export type M4Stack = M3Stack & {
  store: LocalArtifactStore;
  provider: ReturnType<typeof createFakeProviderAdapter>;
  telemetry: Array<{ name: string; attributes: Record<string, string | number | boolean> }>;
  dispatchPending: () => Promise<number>;
  reconcilePending: () => Promise<number>;
  cleanupOrphans: () => Promise<number>;
  cam: (key: string) => Record<string, string>;
};

export async function startM4Stack(options: {
  project: string;
  port: number;
  adminPort: number;
}): Promise<M4Stack> {
  const store = createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-m4-')));
  const provider = createFakeProviderAdapter();
  const telemetry: M4Stack['telemetry'] = [];
  const stack = await startM3Stack({
    ...options,
    artifacts: createApiTransfer(store),
    telemetry: {
      capability: 'redacted-telemetry',
      record: (name, attributes) => {
        telemetry.push({ name, attributes: { ...attributes } });
      },
    },
  });
  const originalStop = stack.stop;
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
     VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute', '{}'::jsonb)`,
    [stack.ids.tenantA, stack.ids.ada],
  );
  const extra = await stack.post(
    '/v1/admin/principals/resolve',
    { issuer: 'https://idp.example', subject: 'cam', kind: 'user', displayName: 'Cam' },
    {
      'x-agentdb-issuer': 'agentdb.local',
      'x-agentdb-subject': 'platform-admin',
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': 'm4-cam',
    },
  );
  stack.ids.cam = String(extra.body['principalId']);
  await stack.post(
    '/v1/admin/memberships',
    { tenantId: stack.ids.tenantA, principalId: stack.ids.cam, role: 'member' },
    {
      'x-agentdb-issuer': 'agentdb.local',
      'x-agentdb-subject': 'platform-admin',
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': 'm4-cam-mem',
    },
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
      const { createCoordinatorCommandPort } = await import(
        '../../packages/database/src/commands/coordinator.ts'
      );
      const { dispatchPendingActions } = await import('../../services/coordinator/src/actions.ts');
      return dispatchPendingActions(
        createCoordinatorCommandPort({
          query: (text, values) => stack.ownerQuery(text, values),
        }),
        provider,
      );
    },
    reconcilePending: async () => {
      const { createCoordinatorCommandPort } = await import(
        '../../packages/database/src/commands/coordinator.ts'
      );
      const { reconcilePendingActions } = await import('../../services/coordinator/src/actions.ts');
      return reconcilePendingActions(
        createCoordinatorCommandPort({
          query: (text, values) => stack.ownerQuery(text, values),
        }),
        provider,
      );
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
      'x-agentdb-issuer': 'https://idp.example',
      'x-agentdb-subject': 'cam',
      'x-agentdb-tenant-id': stack.ids.tenantA,
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': key,
    }),
    stop: originalStop,
  };
}

export { createApiTransfer };
