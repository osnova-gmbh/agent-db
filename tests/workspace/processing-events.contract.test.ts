import { describe, expect, it } from 'vitest';
import { parseRecordProcessingEventRequest } from '../../packages/contracts/src/processing-events.ts';

const request = { generation: 1, stageKey: 'invoice.extract', stageOrder: 1, status: 'completed' };

describe('bounded processing stage event contract', () => {
  it('accepts only declared metrics, codes and finalized artifact commitments', () => {
    expect(
      parseRecordProcessingEventRequest({
        ...request,
        details: {
          attempt: 2,
          model: 'openai/gpt-4.1',
          failureCode: 'invalid_json',
          elapsedSeconds: 0.125,
          margin: '-0.1',
          inputSha256: 'a'.repeat(64),
        },
      }),
    ).toEqual({
      ...request,
      details: {
        attempt: 2,
        model: 'openai/gpt-4.1',
        failureCode: 'invalid_json',
        elapsedSeconds: 0.125,
        margin: '-0.1',
        inputSha256: 'a'.repeat(64),
      },
      evidence: [],
    });
  });

  it.each([
    { tenantId: 'caller-selected' },
    { stageKey: 'invoice body' },
    { stageOrder: 0 },
    { generation: 0 },
    { status: 'booked' },
    { reasonCode: 'raw document body' },
    { details: { body: 'secret' } },
    { details: { candidateCount: true } },
    { details: { elapsedSeconds: Infinity } },
    { details: { margin: '1.5' } },
    { details: { model: 'response with spaces' } },
    { details: { inputSha256: 'bad' } },
    { evidence: [{ artifactId: 'forged' }] },
  ])('rejects unbounded or caller-authority input %j', (patch) => {
    expect(() => parseRecordProcessingEventRequest({ ...request, ...patch })).toThrow(
      'validation_failed',
    );
  });
});
