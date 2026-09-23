import { describe, expect, it } from 'vitest';
import { runPgBossCapabilityProof } from '../../scripts/pgboss-capability-proof.mjs';

describe('pg-boss 12.27.0 delivery capability on PostgreSQL 17', () => {
  it('commits core and queue together and rejects a stale delivery', async () => {
    const proof = await runPgBossCapabilityProof();
    expect(proof).toMatchObject({
      packageVersion: '12.27.0',
      schemaVersion: 37,
      postgresVersion: 17,
      sameDatabase: 'agentdb',
      atomicEnqueue: true,
      atomicSettlement: true,
      staleBeforeSupervisionRejected: true,
      staleAfterRedeliveryRejected: true,
      staleBusinessWriteRejected: true,
      transactionalTouchFailCancel: true,
      deadlineCrossingRolledBack: true,
      heartbeatLapseRejected: true,
      nativeIdOnlyTouchAffected: 1,
      deliveryIdentity: 'jobId + retryCount',
    });
  }, 180_000);
});
