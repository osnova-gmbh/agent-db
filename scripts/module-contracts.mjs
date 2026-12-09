#!/usr/bin/env node
// Offline package contract generation; no deployment credentials or database calls.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import {
  loadModuleBundle,
  generateModuleContractBundle,
  moduleContractSchemas,
} from '../packages/module-kit/dist/index.js';
const [bundlePath, digest, outputDirectory] = process.argv.slice(2);
if (!bundlePath || !digest || !outputDirectory || process.argv.length !== 5)
  throw new Error('usage: module-contracts.mjs BUNDLE_PATH EXACT_SHA256 OUTPUT_DIRECTORY');
const bundle = await loadModuleBundle(bundlePath, digest);
const contracts = generateModuleContractBundle(
  bundle.manifest,
  bundle.artifactSha256,
  bundle.semanticContract,
);
const output = resolve(outputDirectory);
await mkdir(output, { recursive: true });
for (const [name, value] of Object.entries({
  catalog: contracts.catalog,
  openapi: contracts.openapi,
  contracts,
}))
  await writeFile(join(output, `${name}.json`), JSON.stringify(value, null, 2) + '\n');
await writeFile(join(output, 'client.ts'), contracts.typescript);
await writeFile(join(output, 'client.py'), contracts.python);
for (const [name, schema] of Object.entries(moduleContractSchemas(bundle.manifest.formatVersion)))
  await writeFile(join(output, `${name}.schema.json`), JSON.stringify(schema, null, 2) + '\n');
process.stdout.write(
  JSON.stringify({
    moduleKey: contracts.moduleKey,
    version: contracts.version,
    artifactSha256: contracts.artifactSha256,
    outputDirectory: output,
  }) + '\n',
);
