import { createHash } from 'node:crypto';
import type pg from 'pg';
import {
  canonicalJson,
  manifestDigest,
  ModuleContractError,
  type ModuleBundle,
  type ModuleManifest,
  type ModuleResource,
} from '@agentdb/module-kit';

// Exact reviewed release commitments; neither resource similarity nor a version
// claim authorizes a new artifact to adopt the historical invoice object type.
const invoiceArtifacts: Readonly<Record<string, string>> = {
  // Production Invoice schema certifications (226, 228); resource/contract hashes remain exact.
  '1.6.3': 'cdaff53f86025b74b025c9b1cbecbdcdade5b9aedbde3eb9d3b47ea7f2e5de23',
  '1.6.4': '10683db8c4b009d5b0b2a37ae8239a7b428aacc67f5a0f50bac36e93f37d7ca8',
  '1.0.0': '3d1e2e428dd9048110d47a11d13df81bd433d9ae588656831aae2c12cbb6c648',
  // Test-only format-2 rehearsal of 1.0.0 (tests/workspace/fixtures/invoice-package-format2).
  '1.0.1': 'b060c733b9a0407abe4db00be1419af2a0f61339f047f7b13c70a8a55496e863',
  '1.1.0': '83c91c381ddce172851c08d55bd125c2fd559c2141c42789289d2c1c37dbbe6b',
  '1.1.1': '9bde6c54dfdaf50e5ffc305971bea5cd6325ed2dfe0810df3b4946b2c3d25e4a',
  '1.1.2': 'd2631c1e7b7839dde70baf3abd7ec98f920103df271f3d28ed717b408efac65f',
};
const invoiceResource = '827cb32d70148d72a723d21cf5cd934467543846bb91aea862df2049c26d27d0';
const invoiceContract = 'c44e891cbf93ad70bdc8f59f2bb7090e0ded7c49ddd4e69cf051d2bdc86f8cba';
const historicalContract = {
  moduleKey: 'cogit.invoice.v1',
  schemaVersion: 1,
  storage: 'tenant_domain.invoice_documents',
};
const historicalManifest = {
  legacyModuleKey: 'cogit.invoice.v1',
  legacyVersion: 1,
  legacyContract: {
    schemaVersion: 1,
    objectType: 'invoice_document',
    tables: ['invoice_documents', 'invoice_observations', 'invoice_matches'],
    money: 'numeric(18,4)',
    extensions: 'registered scalar fields only',
    bookingAuthority: 'canonical succeeded assignment with applied provider evidence',
  },
  legacyActionReservations: [
    { provider: 'lexware', operations: ['voucher_ingestion', 'voucher_assignment'] },
  ],
};

function digest(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

function objectContract(moduleKey: string, resource: ModuleResource): Record<string, unknown> {
  return { moduleKey, fields: resource.fields, storage: 'tenant_domain' };
}

function collision(): never {
  throw new ModuleContractError('object type collision');
}

async function assertHistoricalInvoice(
  client: pg.Client,
  bundle: ModuleBundle,
  resource: ModuleResource,
): Promise<void> {
  const { manifest } = bundle;
  const contract = objectContract(manifest.moduleKey, resource);
  if (
    manifest.moduleKey !== 'cogit.invoice' ||
    resource.objectType !== 'invoice_document' ||
    resource.objectTypeVersion !== 1 ||
    digest(contract) !== invoiceContract
  )
    collision();
  const legacy = await client.query<{
    manifest: unknown;
    artifact_sha256: string;
    calculated: string;
  }>(
    "SELECT manifest,artifact_sha256,encode(sha256(convert_to((manifest->'legacyContract')::text,'UTF8')),'hex') AS calculated FROM core.module_versions WHERE module_key='cogit.invoice' AND version='0.0.0'",
  );
  if (
    legacy.rowCount !== 1 ||
    canonicalJson(legacy.rows[0]!.manifest) !== canonicalJson(historicalManifest) ||
    legacy.rows[0]!.artifact_sha256 !== legacy.rows[0]!.calculated
  )
    collision();
  const seed = await client.query<{
    version: string;
    artifact_sha256: string;
    manifest: unknown;
    registration: ModuleResource | null;
  }>(
    "SELECT v.version,v.artifact_sha256,v.manifest,r.registration FROM core.module_versions v LEFT JOIN core.module_resources r ON r.module_key=v.module_key AND r.version=v.version AND r.resource_key='invoice-documents' WHERE v.module_key='cogit.invoice' AND v.version=ANY($1::text[])",
    [Object.keys(invoiceArtifacts)],
  );
  if (!seed.rowCount) {
    if (
      invoiceArtifacts[manifest.version] === undefined ||
      bundle.artifactSha256 !== invoiceArtifacts[manifest.version] ||
      resource.key !== 'invoice-documents' ||
      digest(resource) !== invoiceResource
    )
      collision();
    return;
  }
  for (const approved of seed.rows) {
    const artifact = invoiceArtifacts[approved.version];
    if (
      artifact === undefined ||
      approved.artifact_sha256 !== artifact ||
      digest(approved.manifest) !== artifact ||
      !approved.registration ||
      digest(approved.registration) !== invoiceResource ||
      digest(objectContract('cogit.invoice', approved.registration)) !== invoiceContract
    )
      collision();
  }
}

async function assertStoredResources(client: pg.Client, manifest: ModuleManifest): Promise<void> {
  const stored = await client.query<{ resource_key: string; registration: ModuleResource }>(
    'SELECT resource_key,registration FROM core.module_resources WHERE module_key=$1 AND version=$2',
    [manifest.moduleKey, manifest.version],
  );
  if (stored.rowCount !== manifest.resources.length) collision();
  const expected = new Map(manifest.resources.map((resource) => [resource.key, resource]));
  if (
    stored.rows.some(
      (row) =>
        !expected.has(row.resource_key) ||
        canonicalJson(row.registration) !== canonicalJson(expected.get(row.resource_key)),
    )
  )
    collision();
}

export async function assertObjectContracts(
  client: pg.Client,
  bundle: ModuleBundle,
): Promise<{ reused: boolean; missing: Set<string> }> {
  const { manifest, artifactSha256 } = bundle;
  if (manifestDigest(manifest) !== artifactSha256)
    throw new ModuleContractError('artifact approval mismatch');
  const existing = await client.query<{ artifact_sha256: string; manifest: unknown }>(
    'SELECT artifact_sha256,manifest FROM core.module_versions WHERE module_key=$1 AND version=$2',
    [manifest.moduleKey, manifest.version],
  );
  if (existing.rowCount) {
    if (existing.rows[0]!.artifact_sha256 !== artifactSha256)
      throw new ModuleContractError('immutable module version hash');
    if (canonicalJson(existing.rows[0]!.manifest) !== canonicalJson(manifest)) collision();
    await assertStoredResources(client, manifest);
  }
  const seen = new Map<string, string>();
  const missing = new Set<string>();
  for (const resource of manifest.resources) {
    const key = `${resource.objectType}/${resource.objectTypeVersion}`;
    const complete = objectContract(manifest.moduleKey, resource);
    const canonical = canonicalJson(complete);
    if (seen.has(key) && seen.get(key) !== canonical) collision();
    seen.set(key, canonical);
    const found = await client.query<{ contract: unknown }>(
      'SELECT contract FROM core.object_type_versions WHERE type_key=$1 AND type_version=$2',
      [resource.objectType, resource.objectTypeVersion],
    );
    if (!found.rowCount) {
      if (existing.rowCount) collision();
      missing.add(key);
    } else if (canonicalJson(found.rows[0]!.contract) === canonical) {
      // Complete modern commitments may be reused across package versions.
    } else if (
      resource.objectType === 'invoice_document' &&
      resource.objectTypeVersion === 1 &&
      canonicalJson(found.rows[0]!.contract) === canonicalJson(historicalContract)
    )
      await assertHistoricalInvoice(client, bundle, resource);
    else collision();
    const registered = await client.query<{ module_key: string; registration: ModuleResource }>(
      "SELECT module_key,registration FROM core.module_resources WHERE registration->>'objectType'=$1 AND registration->>'objectTypeVersion'=$2",
      [resource.objectType, String(resource.objectTypeVersion)],
    );
    if (
      registered.rows.some(
        (row) =>
          row.module_key !== manifest.moduleKey ||
          canonicalJson(objectContract(row.module_key, row.registration)) !== canonical,
      )
    )
      collision();
  }
  return { reused: Boolean(existing.rowCount), missing };
}
