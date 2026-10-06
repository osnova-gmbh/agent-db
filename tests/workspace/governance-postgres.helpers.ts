import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { inject } from 'vitest';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { seedWorkerSettlementArtifacts } from './artifact-finalize-required.helpers.ts';

export type GovernanceStack = ActionArtifactStack;

/** Every suite owns a fresh database, optionally copied from the migrated pilot.
 * Cold siblings retain their isolated container/volume. stop drops only this DB.
 * Never set AGENTDB_TEST_EXISTING_POSTGRES or use any live project/volume here.
 */
export async function startGovernanceStack(
  label: string,
  adminPort: number,
  historicalMigrationCeiling?: 167,
): Promise<GovernanceStack> {
  if (
    !/^[a-z0-9_]{1,32}$/.test(label) ||
    !Number.isInteger(adminPort) ||
    adminPort < 18200 ||
    adminPort > 18999
  )
    throw new Error('Governance fixture label/port is invalid');
  const baseline = inject('agentdbFixtureBaseline');
  if (baseline !== undefined && historicalMigrationCeiling !== undefined)
    throw new Error('Historical governance fixtures require the cold test configuration');
  const isolatedDatabase =
    baseline === undefined
      ? 'invoice_governance_' + label + '_' + randomUUID().replaceAll('-', '')
      : undefined;
  let stack: GovernanceStack | undefined;
  try {
    stack = await startActionArtifactStack({
      project: 'invoice-governance-tests',
      port: 55539,
      adminPort,
      ...(isolatedDatabase === undefined ? {} : { isolatedDatabase }),
      ...(historicalMigrationCeiling === undefined ? {} : { historicalMigrationCeiling }),
    });
    await seedWorkerSettlementArtifacts(stack.ownerQuery, stack.ids['tenantA']!);
    return stack;
  } catch (error) {
    if (stack) await stack.stop().catch(() => undefined);
    else if (isolatedDatabase !== undefined) {
      // Cold failures own only this freshly generated database, never the pilot.
      await composeQuery(`DROP DATABASE IF EXISTS "${isolatedDatabase}" WITH (FORCE)`, {
        paths: composePaths(fileURLToPath(new URL('../..', import.meta.url))),
        env: { ...process.env, AGENTDB_COMPOSE_PROJECT: 'invoice-governance-tests' },
      }).catch(() => undefined);
    }
    throw error;
  }
}
