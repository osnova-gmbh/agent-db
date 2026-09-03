import { describe, expect, it } from 'vitest';
import {
  GENESIS_HASH,
  GOLDEN_EVENT_RECORD,
  GOLDEN_STREAM_ID,
  GOLDEN_STREAM_POSITION,
  eventRecordHash,
  eventStreamHash,
  rfc8785,
} from '../../packages/contracts/src/index.ts';

const GOLDEN_RECORD_HASH = '9657cc769f31ab958f88ac7a61ce44764df58b63c0d31963bbccbf564b450e1a';
const GOLDEN_STREAM_HASH = '887ebc5e623a2412f919bd773afa83b7ccb925d83c81211c122f0e43f203255a';

describe('agentdb-event-v1 commitments', () => {
  it('canonicalizes the committed record without hash fields', () => {
    const canonical = rfc8785(GOLDEN_EVENT_RECORD);
    expect(canonical).toContain('"acceptedAt":"2026-01-02T03:04:05.006Z"');
    expect(canonical).toContain('"causationId":null');
    expect(canonical).not.toMatch(/recordHash|streamHash|position/);
    expect(canonical.startsWith('{')).toBe(true);
    expect(canonical.includes(' ')).toBe(false);
  });

  it('produces stable record and stream hashes', () => {
    const recordHash = eventRecordHash(GOLDEN_EVENT_RECORD);
    const streamHash = eventStreamHash({
      previousHash: GENESIS_HASH,
      recordHash,
      streamId: GOLDEN_STREAM_ID,
      position: GOLDEN_STREAM_POSITION,
    });
    expect(recordHash.length).toBe(32);
    expect(streamHash.length).toBe(32);
    expect(recordHash.toString('hex')).toMatch(/^[0-9a-f]{64}$/);
    expect(streamHash.toString('hex')).toMatch(/^[0-9a-f]{64}$/);
    expect(recordHash.toString('hex')).toBe(GOLDEN_RECORD_HASH);
    expect(streamHash.toString('hex')).toBe(GOLDEN_STREAM_HASH);
  });
});
