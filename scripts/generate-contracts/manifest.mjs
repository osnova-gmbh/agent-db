import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MANIFEST_PATHS = [
  'docs/release-manifest.json',
  'packages/platform-runtime/src/release-manifest.ts',
];

function renderTsManifest(manifest) {
  return `export const RELEASE_MANIFEST = ${JSON.stringify(manifest, null, 2)} as const;\n`;
}

export function updateReleaseManifests(root, { catalog, openapiDigest, pythonDigest, sdkDigest }) {
  const docsPath = join(root, MANIFEST_PATHS[0]);
  const manifest = JSON.parse(readFileSync(docsPath, 'utf8'));
  manifest.components = {
    product: catalog.product,
    schema: catalog.schema,
    api: catalog.api,
    queue: catalog.queue,
    openapi: openapiDigest,
    sdk: catalog.sdk,
  };
  manifest.generatedClients = {
    typescript: sdkDigest,
    python: pythonDigest,
  };
  writeFileSync(docsPath, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(root, MANIFEST_PATHS[1]), renderTsManifest(manifest));
  return manifest;
}

export { MANIFEST_PATHS };
