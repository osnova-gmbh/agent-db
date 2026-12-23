import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateContractArtifacts } from './generate-contracts.mjs';
import { assertManifestMigrations } from './generate-contracts/manifest.mjs';
import { checkNamingRules } from './generate-naming.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function checkClientPackageVersions(root, sdkSurface) {
  const expected = sdkSurface.split('/')[1];
  const typescript = JSON.parse(readFileSync(join(root, 'packages/sdk/package.json'), 'utf8'));
  const python = readFileSync(join(root, 'clients/python/pyproject.toml'), 'utf8');
  const project = python.match(/^\[project\]\s*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m)?.[1];
  const pythonVersion = project?.match(/^version\s*=\s*"([^"]+)"\s*$/m)?.[1];
  if (!expected || typescript.version !== expected) {
    throw new Error('TypeScript SDK package version does not match SDK surface');
  }
  if (pythonVersion !== expected) {
    throw new Error('Python client package version does not match SDK surface');
  }
}

export async function checkGeneratedContracts(root = repoRoot) {
  checkNamingRules(root);
  const committedOpenapi = readFileSync(join(root, 'docs/openapi.json'), 'utf8');
  const committedSdk = readFileSync(join(root, 'packages/sdk/src/generated.ts'), 'utf8');
  const committedPython = readFileSync(join(root, 'clients/python/agentdb/generated.py'), 'utf8');
  const committedOperations = readFileSync(
    join(root, 'packages/contracts/src/catalog-operations.ts'),
    'utf8',
  );
  const scratch = mkdtempSync(join(tmpdir(), 'agentdb-contracts-'));
  try {
    const generated = await generateContractArtifacts(root, scratch);
    checkClientPackageVersions(root, generated.catalog.sdk);
    if (generated.encoded !== committedOpenapi) {
      throw new Error('generated OpenAPI drifted from docs/openapi.json');
    }
    if (generated.sdk !== committedSdk) {
      throw new Error('generated SDK drifted from packages/sdk/src/generated.ts');
    }
    if (generated.python !== committedPython) {
      throw new Error('generated Python client drifted from clients/python/agentdb/generated.py');
    }
    if (generated.operationsSource !== committedOperations) {
      throw new Error('generated catalog operations drifted');
    }
    for (const name of generated.catalogSchemaNames) {
      if (!generated.schemaRegistry[name]) {
        throw new Error(`schema registry missing catalog schema ${name}`);
      }
    }
    const openapiDigest = sha256(committedOpenapi);
    const sdkDigest = sha256(committedSdk);
    const pythonDigest = sha256(committedPython);
    const manifest = JSON.parse(readFileSync(join(root, 'docs/release-manifest.json'), 'utf8'));
    assertManifestMigrations(root, manifest);
    if (manifest.components.openapi !== openapiDigest) {
      throw new Error('release-manifest openapi digest does not match generated OpenAPI');
    }
    if (manifest.components.sdk !== generated.catalog.sdk) {
      throw new Error('release-manifest sdk surface does not match catalog');
    }
    if (manifest.generatedClients?.typescript !== sdkDigest) {
      throw new Error(
        'release-manifest generatedClients.typescript digest does not match generated SDK',
      );
    }
    if (manifest.generatedClients?.python !== pythonDigest) {
      throw new Error(
        'release-manifest generatedClients.python digest does not match generated Python client',
      );
    }
    if (manifest.components.product !== generated.catalog.product) {
      throw new Error('release-manifest product does not match catalog');
    }
    if (manifest.components.api !== generated.catalog.api) {
      throw new Error('release-manifest api does not match catalog');
    }
    return { ok: true, digest: openapiDigest, sdkDigest, pythonDigest };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  try {
    const result = await checkGeneratedContracts();
    process.stdout.write(
      `generated contracts ok openapi=${result.digest} sdk=${result.sdkDigest} python=${result.pythonDigest}\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  }
}
