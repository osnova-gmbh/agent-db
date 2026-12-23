import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';
import { asProcessingItemResource } from '../../packages/database/src/commands/processing.js';
import { withContractWorkItemIds } from '../../packages/database/src/commands/work-item-ids.js';
import { operationResponseViolations, schemaViolations } from './contract-response.helpers.ts';

// The bodies the core commands of 20261218000400 build. core.finish_idempotency stores the
// same body, so an idempotent replay answers it again.
function acceptedBody(item: string, runId = randomUUID()): Record<string, unknown> {
  return {
    runId,
    status: 'queued',
    version: 1,
    parentShape: 'run',
    itemId: item,
    rootItemId: item,
    links: {
      self: `/v1/runs/${runId}`,
      events: `/v1/runs/${runId}/events`,
      result: `/v1/runs/${runId}/result`,
    },
  };
}

function resumedBody(item: string, parked: string): Record<string, unknown> {
  return {
    taskId: randomUUID(),
    caseId: randomUUID(),
    runId: randomUUID(),
    itemId: item,
    generation: 2,
    checkpointId: randomUUID(),
    priorExecutionId: randomUUID(),
    parentShape: 'run_plus_task',
    rootItemId: parked,
    supersedesItemId: parked,
  };
}

describe('work item ids on the contract', () => {
  it('finds the required fields the stored admission and resume bodies leave out', () => {
    expect(operationResponseViolations('acceptQuery', acceptedBody(randomUUID()))).toEqual([
      '$.rootWorkItemId: required',
    ]);
    expect(
      operationResponseViolations('resumeTask', resumedBody(randomUUID(), randomUUID())),
    ).toEqual([
      '$.workItemId: required',
      '$.dispatchId: required',
      '$.rootWorkItemId: required',
      '$.supersedesWorkItemId: required',
    ]);
  });

  it('adds the contract names next to the stored keys', () => {
    const item = randomUUID();
    const accepted = acceptedBody(item);
    const named = withContractWorkItemIds(accepted);
    expect(named).toEqual({
      ...accepted,
      workItemId: item,
      dispatchId: item,
      rootWorkItemId: item,
    });
    expect(operationResponseViolations('acceptQuery', named)).toEqual([]);

    const parked = randomUUID();
    const resumed = resumedBody(item, parked);
    const continued = withContractWorkItemIds(resumed);
    expect(continued).toEqual({
      ...resumed,
      workItemId: item,
      dispatchId: item,
      rootWorkItemId: parked,
      supersedesWorkItemId: parked,
    });
    expect(operationResponseViolations('resumeTask', continued)).toEqual([]);
  });

  it('keeps a contract name the body already carries', () => {
    const item = randomUUID();
    const dispatchId = randomUUID();
    expect(withContractWorkItemIds({ itemId: item, dispatchId })).toEqual({
      itemId: item,
      workItemId: item,
      dispatchId,
    });
    expect(withContractWorkItemIds({ runId: item })).toEqual({ runId: item });
  });

  it('finds the task fields the task assignment, dependency and transition bodies leave out', () => {
    const taskId = randomUUID();
    const caseId = randomUUID();
    expect(
      operationResponseViolations('transitionTask', {
        taskId,
        lifecycle: 'in_progress',
        version: 2,
        caseId,
      }),
    ).toEqual(['$.title: required']);
    expect(
      operationResponseViolations('assignTask', {
        assignmentId: randomUUID(),
        taskId,
        principalId: randomUUID(),
      }),
    ).toEqual([
      '$.caseId: required',
      '$.title: required',
      '$.lifecycle: required',
      '$.version: required',
    ]);
    expect(
      operationResponseViolations('addTaskDependency', {
        dependencyId: randomUUID(),
        predecessorId: randomUUID(),
        successorId: taskId,
        condition: 'terminal',
      }),
    ).toEqual([
      '$.taskId: required',
      '$.caseId: required',
      '$.title: required',
      '$.lifecycle: required',
      '$.version: required',
    ]);
  });
});

describe('contract response validation', () => {
  it('checks types, bounds, formats, enums and constants', () => {
    expect(schemaViolations({ type: 'integer', minimum: 1 }, 0)).toEqual(['$: below 1']);
    expect(schemaViolations({ type: 'integer' }, 1.5)).toEqual(['$: expected integer, got number']);
    expect(schemaViolations({ type: 'number' }, 2)).toEqual([]);
    expect(schemaViolations({ type: 'string', format: 'uuid' }, 'item-1')).toEqual([
      '$: not a uuid',
    ]);
    expect(schemaViolations({ type: 'string', format: 'date-time' }, '2026-12-22')).toEqual([
      '$: not a date-time',
    ]);
    expect(schemaViolations({ type: 'string', pattern: '^[a-f0-9]{64}$' }, 'A'.repeat(64))).toEqual(
      ['$: does not match ^[a-f0-9]{64}$'],
    );
    expect(schemaViolations({ type: 'string', enum: ['queued'] }, 'ready')).toEqual([
      '$: "ready" is not one of ["queued"]',
    ]);
    expect(schemaViolations({ type: 'boolean', const: true }, false)).toEqual([
      '$: false is not true',
    ]);
    expect(schemaViolations({ type: 'string', nullable: true }, null)).toEqual([]);
    expect(schemaViolations({ type: 'string' }, null)).toEqual(['$: expected string, got null']);
  });

  it('checks objects, arrays, references and combinators', () => {
    const closed: JsonSchema = {
      type: 'object',
      additionalProperties: false,
      properties: { id: { type: 'string', format: 'uuid' } },
      required: ['id'],
    };
    expect(schemaViolations(closed, { id: randomUUID(), extra: 1 })).toEqual([
      '$.extra: not allowed',
    ]);
    expect(schemaViolations({ type: 'array', items: closed, maxItems: 1 }, [{}, {}])).toEqual([
      '$: more than 1 items',
      '$[0].id: required',
      '$[1].id: required',
    ]);
    expect(schemaViolations({ $ref: '#/components/schemas/NoSuchSchema' }, {})).toEqual([
      '$: unknown schema NoSuchSchema',
    ]);
    expect(
      schemaViolations({ $ref: '#/components/schemas/RunResource' }, { runId: randomUUID() }),
    ).toEqual(['$.lifecycle: required', '$.version: required']);
    const conditional: JsonSchema = {
      allOf: [
        {
          if: { properties: { parentShape: { const: 'task' } }, required: ['parentShape'] },
          then: { not: { required: ['runId'] } },
        },
      ],
    };
    expect(schemaViolations(conditional, { parentShape: 'task', runId: randomUUID() })).toEqual([
      '$: matches a forbidden schema',
    ]);
    expect(schemaViolations(conditional, { parentShape: 'run', runId: randomUUID() })).toEqual([]);
    expect(schemaViolations({ oneOf: [{ type: 'string' }, { type: 'string' }] }, 'x')).toEqual([
      '$: matches 2 of oneOf, not 1',
    ]);
    expect(schemaViolations({ anyOf: [{ required: ['a'] }, { required: ['b'] }] }, {})).toEqual([
      '$: matches none of anyOf',
    ]);
  });
});

// The body core.processing_item_json builds for a managed intake row after its first claim.
function processingBody(state: string, attempts: number): Record<string, unknown> {
  const item = randomUUID();
  return {
    processingId: item,
    itemId: item,
    kind: 'intake',
    namespace: 'contract.intake',
    contentSha256: 'a'.repeat(64),
    configurationSha256: 'b'.repeat(64),
    sourceArtifactId: randomUUID(),
    intakeId: randomUUID(),
    runId: randomUUID(),
    state,
    availableAt: '2026-12-22T10:00:00.5+00:00',
    attempts,
    maxAttempts: 3,
    retryDelaySeconds: 30,
    generation: 2,
    version: 2,
  };
}

describe('processing items on the contract', () => {
  it.each([
    ['ready', 0, 'queued'],
    ['ready', 1, 'retry'],
    ['claimed', 1, 'processing'],
    ['done', 1, 'completed'],
    ['held', 1, 'review_required'],
    ['dead', 3, 'review_required'],
    ['parked', 0, 'paused'],
  ])('answers a %s row with %i attempts as %s', (queueState, attempts, state) => {
    const body = processingBody(queueState, attempts);
    expect(operationResponseViolations('getProcessingItem', body)).not.toEqual([]);
    const item = asProcessingItemResource(body) as Record<string, unknown>;
    expect(operationResponseViolations('getProcessingItem', item)).toEqual([]);
    expect(item).toMatchObject({
      state,
      workItemId: body['processingId'],
      dispatchId: body['processingId'],
    });
    if (state === 'retry') expect(item['retryAt']).toBe('2026-12-22T10:00:00.500Z');
    else expect(item).not.toHaveProperty('retryAt');
  });

  it('leaves other answers as they are', () => {
    const page = { items: [], nextCursor: null };
    expect(asProcessingItemResource(page)).toBe(page);
    expect(asProcessingItemResource(undefined)).toBeUndefined();
  });
});
