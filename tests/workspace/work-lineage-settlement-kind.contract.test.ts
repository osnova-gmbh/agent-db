import { describe, expect, it } from 'vitest';
import { CONTRACT_SCHEMA_REGISTRY, getContractSchema } from '../../packages/contracts/src/index.ts';

describe('work lineage contract (WS3-T04)', () => {
  it('registers lineage fields on QueryAccepted and AttemptResource', () => {
    const accepted = CONTRACT_SCHEMA_REGISTRY.QueryAccepted;
    expect(accepted.properties?.parentShape?.enum).toEqual(['run', 'run_plus_task']);
    expect(accepted.properties?.rootWorkItemId).toBeDefined();
    expect(accepted.required).toContain('rootWorkItemId');
    expect(accepted.properties?.parentShape?.enum).not.toContain('case_task');

    const attempt = CONTRACT_SCHEMA_REGISTRY.AttemptResource;
    expect(attempt.properties?.settlementKind?.enum).toEqual([
      'succeeded',
      'failed',
      'cancelled',
      'superseded',
      'continued',
    ]);
    expect(attempt.properties?.rootWorkItemId).toBeDefined();
  });

  it('registers resume lineage fields on ResumedTaskResource', () => {
    const resumed = getContractSchema('ResumedTaskResource');
    expect(resumed.properties?.rootWorkItemId).toBeDefined();
    expect(resumed.properties?.supersedesWorkItemId).toBeDefined();
    expect(resumed.required).toContain('rootWorkItemId');
    expect(resumed.required).toContain('supersedesWorkItemId');
    expect(resumed.properties?.parentShape?.enum).toEqual(['task', 'run_plus_task']);
    expect(resumed.required).toContain('caseId');
    expect(resumed.required).toContain('priorExecutionId');
    expect(resumed.properties?.runId).toBeDefined();
  });

  it('accepts run_plus_task query acceptance shape', () => {
    const accepted = CONTRACT_SCHEMA_REGISTRY.QueryAccepted;
    expect(accepted.properties?.parentShape?.enum).toContain('run_plus_task');
  });
});
