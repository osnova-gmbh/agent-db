import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';

const MANIFEST_PATHS = [
  'docs/release-manifest.json',
  'packages/platform-runtime/src/release-manifest.ts',
];

export function migrationIdentities(root) {
  return readdirSync(join(root, 'migrations/core'))
    .filter((name) => /^\d{14}__[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/.test(name))
    .sort()
    .map((name) => name.slice(0, -4));
}

export function assertManifestMigrations(root, manifest) {
  if (JSON.stringify(manifest.core?.migrations) !== JSON.stringify(migrationIdentities(root))) {
    throw new Error('release-manifest migrations do not match migrations/core');
  }
}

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
  outputRoot = root,
) {
  const docsPath = join(root, MANIFEST_PATHS[0]);
  const prettierConfig = (await resolveConfig(join(root, '.prettierrc.json'))) ?? {};
  const manifest = JSON.parse(readFileSync(docsPath, 'utf8'));
  const migrations = migrationIdentities(root);
  manifest.core.migrations = migrations;
  const latest = migrations.at(-1);
  if (latest) {
    manifest.core.minRequiredVersion = latest.slice(0, 14);
  }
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
  mkdirSync(join(outputRoot, 'packages/platform-runtime/src'), { recursive: true });
  writeFileSync(
    join(outputRoot, MANIFEST_PATHS[0]),
    await renderManifest(manifest, 'json', prettierConfig),
  );
  writeFileSync(
    join(outputRoot, MANIFEST_PATHS[1]),
    await renderManifest(manifest, 'typescript', prettierConfig),
  );
  return manifest;
}

export { MANIFEST_PATHS };
