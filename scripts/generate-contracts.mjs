import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCatalogOperationsSource,
  loadContractSource,
} from './generate-contracts/load-source.mjs';
import { updateReleaseManifests } from './generate-contracts/manifest.mjs';
import { buildOpenApiDocument } from './generate-contracts/openapi.mjs';
import { buildPythonClient } from './generate-contracts/python-client.mjs';
import { buildTypeScriptClient } from './generate-contracts/typescript-client.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function digest(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function writeGenerated(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

export async function generateContractArtifacts(root = repoRoot, outputRoot = root) {
  const source = await loadContractSource(root);
  const { catalog, schemaRegistry, catalogSchemaNames } = source;
  if (catalog.operations.length < 40) {
    throw new Error(`catalog parsed ${catalog.operations.length} operations`);
  }

  const operationsSource = buildCatalogOperationsSource(catalog.operations);
  const openapi = buildOpenApiDocument(source);
  const openapiEncoded = `${JSON.stringify(openapi, null, 2)}\n`;
  const sdk = buildTypeScriptClient(source);
  const python = buildPythonClient(source);

  const openapiPath = join(outputRoot, 'docs/openapi.json');
  const sdkPath = join(outputRoot, 'packages/sdk/src/generated.ts');
  const pythonPath = join(outputRoot, 'clients/python/agentdb/generated.py');
  const pythonInitPath = join(outputRoot, 'clients/python/agentdb/__init__.py');
  const operationsPath = join(outputRoot, 'packages/contracts/src/catalog-operations.ts');

  writeGenerated(operationsPath, operationsSource);
  writeGenerated(openapiPath, openapiEncoded);
  writeGenerated(sdkPath, sdk);
  writeGenerated(pythonPath, python);
  writeGenerated(
    pythonInitPath,
    `from .generated import AgentDbClient, AgentDbError, AgentDbRequestOptions, PYTHON_CLIENT_SURFACE, SDK_PACKAGE_VERSION\n\n__all__ = ['AgentDbClient', 'AgentDbError', 'AgentDbRequestOptions', 'PYTHON_CLIENT_SURFACE', 'SDK_PACKAGE_VERSION']\n`,
  );

  const openapiDigest = digest(openapiEncoded);
  const sdkDigest = digest(sdk);
  const pythonDigest = digest(python);
  const manifest =
    outputRoot === root
      ? await updateReleaseManifests(root, { catalog, openapiDigest, pythonDigest, sdkDigest })
      : undefined;

  return {
    digest: openapiDigest,
    sdkDigest,
    pythonDigest,
    catalog,
    openapiPath,
    sdkPath,
    pythonPath,
    encoded: openapiEncoded,
    sdk,
    python,
    operationsSource,
    manifest,
    catalogSchemaNames,
    schemaRegistry,
  };
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const result = await generateContractArtifacts();
  process.stdout.write(
    `generated openapi digest ${result.digest} python digest ${result.pythonDigest} sdk digest ${result.sdkDigest}\n`,
  );
}
