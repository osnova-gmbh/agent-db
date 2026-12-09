import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MESSAGE_RETENTION_DAYS,
  applyMessageRetention,
  messageRetentionSeconds,
} from '../../packages/database/src/messaging/retention.ts';

const external = { maxTtlSeconds: 3600 };
const native = {};

describe('delivered message retention', () => {
  it('defaults to 90 days for native and external messages', () => {
    expect(DEFAULT_MESSAGE_RETENTION_DAYS).toBe(90);
    expect(messageRetentionSeconds()).toBe(90 * 86_400);
    const applied = applyMessageRetention(undefined, native, external);
    expect(applied.native.retentionSeconds).toBe(7_776_000);
    expect(applied.external.retentionSeconds).toBe(7_776_000);
  });

  it('is configurable in days', () => {
    expect(applyMessageRetention(30, native, external).external.retentionSeconds).toBe(2_592_000);
    expect(
      applyMessageRetention(30, { retentionSeconds: 2_592_000 }, external).native.retentionSeconds,
    ).toBe(2_592_000);
  });

  it('rejects invalid, conflicting or too-short retention', () => {
    for (const days of [0, -1, 1.5, 3651, Number.NaN])
      expect(() => messageRetentionSeconds(days)).toThrow('retention');
    expect(() => applyMessageRetention(90, { retentionSeconds: 600 }, external)).toThrow(
      'conflicts',
    );
    expect(() => applyMessageRetention(1, native, { maxTtlSeconds: 2 * 86_400 })).toThrow(
      'retry horizon',
    );
  });
});
