import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { inject } from 'vitest';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { seedWorkerSettlementArtifacts } from './artifact-finalize-required.helpers.ts';
import { isOwnedColdGovernance } from './query-wait-stack.helpers.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  discoverCoreMigrations,
  ensureLedger,
  loadApplied,
  runCoreMigrations,
  verifyAppliedPrefix,
} from '../../packages/db-core/src/migration/index.ts';

export type GovernanceStack = ActionArtifactStack;
interface ColdGovernanceIsolation {
  project: string;
  port: number;
}
const ownedColdStacks = new WeakMap<GovernanceStack, ColdGovernanceIsolation>();

/** Every suite owns a fresh database, optionally copied from the migrated pilot.
 * Cold siblings retain their isolated container/volume. stop drops only this DB.
 * Never set AGENTDB_TEST_EXISTING_POSTGRES or use any live project/volume here.
 */
export async function startGovernanceStack(
  label: string,
  adminPort: number,
  historicalMigrationCeiling?: 167 | 199 | 200,
  coldIsolation?: ColdGovernanceIsolation,
): Promise<GovernanceStack> {
  if (
    !/^[a-z0-9_]{1,32}$/.test(label) ||
    !Number.isInteger(adminPort) ||
    adminPort < 18200 ||
    adminPort > 18999
  )
    throw new Error('Governance fixture label/port is invalid');
  const baseline = inject('agentdbFixtureBaseline');
  if (
    coldIsolation &&
    (!isOwnedColdGovernance(coldIsolation.project, coldIsolation.port) || baseline !== undefined)
  )
    throw new Error('Owned cold governance isolation requires its own project and port');
  if (baseline !== undefined && historicalMigrationCeiling !== undefined)
    throw new Error('Historical governance fixtures require the cold test configuration');
  const isolatedDatabase =
    baseline === undefined
      ? 'invoice_governance_' + label + '_' + randomUUID().replaceAll('-', '')
      : undefined;
  let stack: GovernanceStack | undefined;
  try {
    stack = await startActionArtifactStack({
      project: coldIsolation?.project ?? 'invoice-governance-tests',
      port: coldIsolation?.port ?? 55539,
      adminPort,
      ...(isolatedDatabase === undefined ? {} : { isolatedDatabase }),
      ...(historicalMigrationCeiling === undefined ? {} : { historicalMigrationCeiling }),
    });
    if (coldIsolation) ownedColdStacks.set(stack, { ...coldIsolation });
    await seedWorkerSettlementArtifacts(stack.ownerQuery, stack.ids['tenantA']!);
    return stack;
  } catch (error) {
    if (stack) await stack.stop().catch(() => undefined);
    else if (isolatedDatabase !== undefined && coldIsolation === undefined) {
      // Cold failures own only this freshly generated database, never the pilot.
      await composeQuery(`DROP DATABASE IF EXISTS "${isolatedDatabase}" WITH (FORCE)`, {
        paths: composePaths(fileURLToPath(new URL('../..', import.meta.url))),
        env: { ...process.env, AGENTDB_COMPOSE_PROJECT: 'invoice-governance-tests' },
      }).catch(() => undefined);
    }
    throw error;
  }
}

/** Forward-only migration of this helper's owned cold fixture, never a live database. */
export async function migrateGovernanceFixture(
  stack: GovernanceStack,
  historicalCeiling?: 199 | 200,
): Promise<void> {
  const { database, host, port } = stack.apiConnection;
  const isolation = ownedColdStacks.get(stack);
  if (
    host !== '127.0.0.1' ||
    (port !== 55539 &&
      (!isolation ||
        port !== isolation.port ||
        !isOwnedColdGovernance(isolation.project, isolation.port))) ||
    typeof database !== 'string' ||
    !/^invoice_governance_[a-z0-9_]+$/.test(database)
  )
    throw new Error('Historical upgrade requires an owned cold governance database');
  const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
  const root = fileURLToPath(new URL('../..', import.meta.url));
  if (historicalCeiling === undefined) {
    await runCoreMigrations(root, config, { mode: 'up' });
    return;
  }
  const lock = await acquireCoreMigrationLock(config);
  try {
    await lock.client.query('SET ROLE agentdb_owner');
    await ensureLedger(lock.client);
    await applyPending(
      lock.client,
      verifyAppliedPrefix(
        discoverCoreMigrations(root).filter((migration) => migration.sequence <= historicalCeiling),
        await loadApplied(lock.client),
      ),
    );
  } finally {
    await lock.release();
  }
}
