import { describe, expect, it } from 'vitest';
import { settingTook } from '../../scripts/message-load/pg-tuning/settings.mjs';

describe('pg-tuning setting read-back', () => {
  it('accepts pglz for wal_compression=on and the method names as set', () => {
    expect(settingTook('wal_compression', 'on', 'pglz')).toBe(true);
    expect(settingTook('wal_compression', 'true', 'pglz')).toBe(true);
    expect(settingTook('wal_compression', 'lz4', 'lz4')).toBe(true);
    expect(settingTook('wal_compression', 'off', 'off')).toBe(true);
    expect(settingTook('wal_compression', 'on', 'off')).toBe(false);
    expect(settingTook('wal_compression', 'lz4', 'pglz')).toBe(false);
  });

  it('compares booleans by meaning and other values as text', () => {
    expect(settingTook('jit', 'off', 'off')).toBe(true);
    expect(settingTook('jit', 'false', 'off')).toBe(true);
    expect(settingTook('jit', 'off', 'on')).toBe(false);
    expect(settingTook('commit_delay', '200', '200')).toBe(true);
    expect(settingTook('commit_delay', '200', '0')).toBe(false);
    expect(settingTook('shared_buffers', '1939MB', '1939MB')).toBe(true);
  });
});
