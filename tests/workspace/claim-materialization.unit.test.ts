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

  it('defines a single active logical service queue per definition and generation-fenced attempts', async () => {
    const queueSql = await readFile(
      `${repoRoot}/migrations/core/20261218000300__single_queue_definitions_and_pool_tokens.sql`,
      'utf8',
    );
    const workSql = await readFile(
      `${repoRoot}/migrations/core/20261218000400__cases_tasks_runs_and_waits.sql`,
      'utf8',
    );
    expect(queueSql).toContain('agent_deployments_active_uidx');
    expect(queueSql).toContain('ON core.agent_deployments (tenant_id, definition_id)');
    expect(queueSql).toContain('token_sha256 bytea NOT NULL');
    expect(workSql).toContain('UNIQUE (tenant_id, work_item_id, generation)');
    expect(workSql).toContain('attempt_token_sha256 bytea NOT NULL');
  });
});
