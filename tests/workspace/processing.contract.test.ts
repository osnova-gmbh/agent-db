import { describe, expect, it } from 'vitest';
import {
  parseAdmitProcessingIntakeRequest,
  parsePutDiscoveryCheckpointRequest,
  parseSettleProcessingAttemptRequest,
} from '../../packages/contracts/src/index.ts';

const id = '11111111-1111-4111-8111-111111111111';
const sha = 'a'.repeat(64);
const attachment = { artifactId: id, sha256: sha, byteLength: 2, mediaType: 'application/pdf' };
const admission = {
  namespace: 'account',
  sourceArtifactId: id,
  contentSha256: sha,
  configurationSha256: sha,
  inputAttachments: [attachment],
  intake: {
    source: 'test',
    externalEventId: 'receipt',
    artifactId: id,
    artifact: {
      sha256: sha,
      byteLength: 2,
      mediaType: 'application/pdf',
      classification: 'restricted',
    },
    sourceType: 'test.document',
  },
};
describe('processing request boundaries', () => {
  it('binds source commitment and rejects caller-supplied authority', () => {
    expect(parseAdmitProcessingIntakeRequest(admission).maxAttempts).toBe(3);
    for (const overrides of [
      { inputAttachments: [] },
      { contentSha256: 'b'.repeat(64) },
      { tenantId: id },
      { maxAttempts: 0 },
      { maxAttempts: 11 },
      { retryDelaySeconds: -1 },
    ]) {
      expect(() => parseAdmitProcessingIntakeRequest({ ...admission, ...overrides })).toThrow();
    }
  });
  it('bounds checkpoints by UTF8 bytes and requires evidence for outcomes', () => {
    expect(() =>
      parsePutDiscoveryCheckpointRequest({
        namespace: 'n',
        key: 'k',
        expectedVersion: 0,
        state: { text: '€'.repeat(22000) },
      }),
    ).toThrow();
    expect(() =>
      parseSettleProcessingAttemptRequest({
        generation: 1,
        outcome: 'completed',
        reasonCode: 'ok',
      }),
    ).toThrow();
    expect(() =>
      parseSettleProcessingAttemptRequest({
        generation: 0,
        outcome: 'completed',
        reasonCode: 'ok',
        resultArtifactId: id,
      }),
    ).toThrow();
    expect(
      parseSettleProcessingAttemptRequest({
        generation: 1,
        outcome: 'paused',
        reasonCode: 'awaiting_action',
        resultArtifactId: id,
        checkpointId: id,
      }).checkpointId,
    ).toBe(id);
    expect(() =>
      parseSettleProcessingAttemptRequest({
        generation: 1,
        outcome: 'completed',
        reasonCode: 'ok',
        resultArtifactId: id,
        checkpointId: id,
      }),
    ).toThrow();
  });
});
