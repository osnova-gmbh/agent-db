import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SDK_SURFACE } from '../../packages/contracts/src/catalog.ts';
import { checkClientPackageVersions } from '../../scripts/check-generated-contracts.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures: string[] = [];

afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(typescript: string, python: string): string {
  const root = mkdtempSync(join(tmpdir(), 'agentdb-client-release-'));
  fixtures.push(root);
  mkdirSync(join(root, 'packages/sdk'), { recursive: true });
  mkdirSync(join(root, 'clients/python'), { recursive: true });
  writeFileSync(join(root, 'packages/sdk/package.json'), JSON.stringify({ version: typescript }));
  writeFileSync(join(root, 'clients/python/pyproject.toml'), python);
  return root;
}

describe('client release coordination', () => {
  it('matches installable package versions to the advertised SDK surface', () => {
    expect(() => checkClientPackageVersions(repoRoot, SDK_SURFACE)).not.toThrow();
  });

  it('rejects stale Python metadata even when generated contracts match', () => {
    const root = fixture('0.1.12', '[project]\nversion = "0.1.11"\n');
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('Python client');
  });

  it('rejects stale TypeScript package metadata', () => {
    const root = fixture('0.1.11', '[project]\nversion = "0.1.12"\n');
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('TypeScript SDK');
  });

  it('does not mistake another TOML table version for the Python package version', () => {
    const root = fixture(
      '0.1.12',
      '[project]\nname = "agentdb-client"\n[tool.example]\nversion = "0.1.12"\n',
    );
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('Python client');
  });

  it('registers a forward migration matching readiness and claim compatibility', () => {
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
    const identity = '000226__messaging_client_release';
    expect(manifest.core.migrations).toContain(identity);
    const migration = readFileSync(join(repoRoot, `migrations/core/${identity}.sql`), 'utf8');
    expect(migration).toContain(`version='${manifest.components.sdk}'`);
    expect(migration).toContain(`'sdkSurface','${SDK_SURFACE}'`);
    const queryRelease = '000227__messaging_query_contract';
    // The query contract follows the client release; later migrations may follow it.
    const order: string[] = manifest.core.migrations;
    expect(order.indexOf(queryRelease)).toBe(order.indexOf(identity) + 1);
    const queryMigration = readFileSync(
      join(repoRoot, `migrations/core/${queryRelease}.sql`),
      'utf8',
    );
    // Migration 227 keeps the digest it published; migration 240 publishes the current one
    // after budget_exhausted and caller_suspended joined the error codes.
    expect(queryMigration).toContain(
      "version='1744a280f607da8424eac4e0aa62f2585f3dccaf8c4a647c5099b2437d08c12a'",
    );
    const budgetRelease = '000240__message_spend_budgets';
    expect(order.indexOf(budgetRelease)).toBeGreaterThan(order.indexOf(queryRelease));
    const budgetMigration = readFileSync(
      join(repoRoot, `migrations/core/${budgetRelease}.sql`),
      'utf8',
    );
    // Migration 240 published the digest after its error codes; migration 310 publishes
    // the current one after the tenant purge routes joined the document.
    expect(budgetMigration).toContain(
      "version='68d1159f94f7f0c8cf38362177b37072a7cf856ba95bfbfcbd01b8fad1f74daa'",
    );
    const purgeRelease = '000310__tenant_purge';
    expect(order.indexOf(purgeRelease)).toBeGreaterThan(order.indexOf(budgetRelease));
    const purgeMigration = readFileSync(
      join(repoRoot, `migrations/core/${purgeRelease}.sql`),
      'utf8',
    );
    // Migration 310 published the digest with the purge routes; migration 350 publishes
    // the current one after the purge status schema was aligned with its response.
    expect(purgeMigration).toContain(
      "version='e99c6fbf397ca05c321dc6eb14c733916c734a42472db1903a5c4e3eda9328a0'",
    );
    const purgeSchemaRelease = '000350__tenant_purge_domain_schemas';
    expect(order.indexOf(purgeSchemaRelease)).toBeGreaterThan(order.indexOf(purgeRelease));
    const purgeSchemaMigration = readFileSync(
      join(repoRoot, `migrations/core/${purgeSchemaRelease}.sql`),
      'utf8',
    );
    expect(purgeSchemaMigration).toContain(
      "version='c3e2a000876225237669cd2a45d4937ee8a83d55d3ff1079f08f300c2ad1707e'",
    );
    const invoiceRelease = '000391__invoice_review_release';
    expect(order.indexOf(invoiceRelease)).toBeGreaterThan(order.indexOf(purgeSchemaRelease));
    const invoiceMigration = readFileSync(
      join(repoRoot, `migrations/core/${invoiceRelease}.sql`),
      'utf8',
    );
    expect(invoiceMigration).toContain(`version = '${manifest.components.openapi}'`);
  });
});
