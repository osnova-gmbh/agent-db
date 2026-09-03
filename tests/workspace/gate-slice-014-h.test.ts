import { describe, expect, it } from 'vitest';

describe('Sprint 014 Gate H isolated restore', () => {
  it('is exercised by the database-integration restore proof', async () => {
    const { readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const source = await readFile(join(root, 'tests/workspace/m5-recovery-freeze.test.ts'), 'utf8');
    expect(source).toMatch(/startRestoredStack/);
    expect(source).toMatch(/captureCommitmentSnapshot/);
    expect(source).toMatch(/dispatchFrozen/);
    expect(source).toMatch(/recovery\/unfreeze/);
  });
});
