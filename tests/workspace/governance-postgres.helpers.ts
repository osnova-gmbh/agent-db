import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { seedWorkerSettlementArtifacts } from './artifact-finalize-required.helpers.ts';

export type GovernanceStack = ActionArtifactStack;

/** One explicitly isolated container; every suite gets a new migrated database.
 * The container/volume are kept for sibling suites. stop drops only this random DB.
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
  const isolatedDatabase = 'invoice_governance_' + label + '_' + randomUUID().replaceAll('-', '');
  let stack: GovernanceStack;
  try {
    stack = await startActionArtifactStack({
      project: 'invoice-governance-tests',
      port: 55539,
      adminPort,
      isolatedDatabase,
      ...(historicalMigrationCeiling === undefined ? {} : { historicalMigrationCeiling }),
    });
  } catch (error) {
    // Even a failed migration owns only this freshly generated database.
    await composeQuery(`DROP DATABASE IF EXISTS "${isolatedDatabase}" WITH (FORCE)`, {
      paths: composePaths(fileURLToPath(new URL('../..', import.meta.url))),
      env: { ...process.env, AGENTDB_COMPOSE_PROJECT: 'invoice-governance-tests' },
    }).catch(() => undefined);
    throw error;
  }
  await seedWorkerSettlementArtifacts(stack.ownerQuery, stack.ids['tenantA']!);
  return stack;
}
