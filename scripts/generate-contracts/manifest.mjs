import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';

const MANIFEST_PATHS = [
  'docs/release-manifest.json',
  'packages/platform-runtime/src/release-manifest.ts',
];

async function renderManifest(manifest, parser, prettierConfig) {
  const source =
    parser === 'typescript'
      ? `export const RELEASE_MANIFEST = ${JSON.stringify(manifest, null, 2)} as const;\n`
      : `${JSON.stringify(manifest, null, 2)}\n`;
  return format(source, { ...prettierConfig, parser });
}

export async function updateReleaseManifests(
  root,
  { catalog, openapiDigest, pythonDigest, sdkDigest },
) {
  const docsPath = join(root, MANIFEST_PATHS[0]);
  const prettierConfig = (await resolveConfig(join(root, '.prettierrc.json'))) ?? {};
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
  writeFileSync(docsPath, await renderManifest(manifest, 'json', prettierConfig));
  writeFileSync(
    join(root, MANIFEST_PATHS[1]),
    await renderManifest(manifest, 'typescript', prettierConfig),
  );
  return manifest;
}

export { MANIFEST_PATHS };
