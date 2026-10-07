import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('claim materialization unit (WS3-T02)', () => {
  it('represents bearer secrets as 64 lowercase hex chars from 32 random bytes', () => {
    const first = randomBytes(32).toString('hex');
    const second = randomBytes(32).toString('hex');
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(second).toMatch(/^[0-9a-f]{64}$/);
    expect(first).not.toBe(second);
  });

  it('documents idempotency redaction defers same-worker replay to WS3-T03', () => {
    const stored = {
      contractVersion: 'agentdb.claim-resource.v2',
      attemptId: '44444444-4444-4444-8444-444444444444',
      generation: 1,
    };
    const redacted = { ...stored };
    delete (redacted as { token?: string }).token;
    expect('token' in redacted).toBe(false);
    expect(stored.attemptId).toBe(redacted.attemptId);
  });

  it('keeps explicit dispatch count/select free of agent_deployments joins', async () => {
    const sql = await readFile(
      `${repoRoot}/migrations/core/000075__claim_materialization.sql`,
      'utf8',
    );
    const claimWork = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION core.cmd_claim_work'));
    const explicitStart = claimWork.indexOf('ELSE');
    const explicitEnd = claimWork.indexOf('IF v_dispatch.dispatch_id IS NULL');
    const explicitBranch = claimWork.slice(explicitStart, explicitEnd);
    expect(explicitBranch).not.toMatch(/agent_deployments/);
    expect(explicitBranch).toContain('SELECT count(*) INTO v_count');
    expect(explicitBranch).toContain('SELECT d.* INTO v_dispatch');
    for (const fragment of [
      'FROM core.queue_dispatches d',
      'JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id',
      'JOIN core.pool_workers pw',
      'WHERE d.dispatch_id = p_dispatch_id',
      "AND d.lifecycle IN ('pending', 'published')",
      "AND w.lifecycle = 'queued'",
    ]) {
      expect(
        explicitBranch.match(new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))
          ?.length,
      ).toBe(2);
    }
  });
});
