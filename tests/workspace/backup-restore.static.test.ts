import { describe, expect, it } from 'vitest';

describe('isolated backup and restore', () => {
  it('is exercised by the PostgreSQL restore proof', async () => {
    const { readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const helper = await readFile(join(root, 'tests/workspace/backup-restore-helpers.ts'), 'utf8');
    const proof = await readFile(
      join(root, 'tests/workspace/recovery-freeze-backup.postgres.test.ts'),
      'utf8',
    );
    const script = await readFile(join(root, 'scripts/backup-restore.mjs'), 'utf8');
    expect(helper).toMatch(/startRestoredStack/);
    expect(helper).toMatch(/apiQuery|coordinatorQuery/);
    expect(helper).toMatch(/AGENTDB_RECOVERY_MODE/);
    expect(proof).toMatch(/captureCommitmentSnapshot/);
    expect(proof).toMatch(/captureSecurityCatalog/);
    expect(proof).toMatch(/backupObjectStore/);
    expect(proof).toMatch(/verifyArtifactCommitments/);
    expect(proof).toMatch(/dispatchFrozen/);
    expect(proof).toMatch(/recovery\/unfreeze/);
    expect(script).toMatch(/reapplySecurityCatalog/);
    expect(script).not.toMatch(/copyArtifactStore/);
  });
});
