import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { installInvoicePackage } from './invoice-package-install.helpers.ts';

// Rehearses the Invoice re-release in manifest format 2: the same migrations and files as
// the approved format-1 test artefact, bound to module platform contract 1.0 instead of
// the schema heads 177 to 199, installed on the current head without recertification.
describe('format-2 Invoice test bundle', () => {
  let stack: GovernanceStack;
  beforeAll(async () => {
    stack = await startGovernanceStack('invoice_format2', 18877);
  }, 180000);
  afterAll(async () => {
    await stack?.stop();
  }, 60000);

  it('installs on the current schema head through the platform contract', async () => {
    const head = await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations');
    expect(Number(head.rows[0].head)).toBeGreaterThan(199);
    const { manifest, artifactSha256 } = await installInvoicePackage(
      stack,
      undefined,
      'invoice-package-format2',
    );
    expect(manifest).toMatchObject({
      formatVersion: 2,
      platform: { contract: { major: 1, minor: 0 } },
    });
    const installed = await stack.ownerQuery(
      'SELECT version,artifact_sha256,status FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
      [stack.ids['tenantA'], 'cogit.invoice'],
    );
    expect(installed.rows).toEqual([
      { version: '1.0.1', artifact_sha256: artifactSha256, status: 'installed' },
    ]);
  });
});
