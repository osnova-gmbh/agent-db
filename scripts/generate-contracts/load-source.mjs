import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function readCatalogConstants(source) {
  const read = (name) => {
    const found = source.match(new RegExp(`export const ${name} = '([^']+)'`));
    if (!found) throw new Error(`missing ${name}`);
    return found[1];
  };
  return {
    product: read('PRODUCT_VERSION'),
    api: read('API_VERSION'),
    sdk: read('SDK_SURFACE'),
    schema: read('SCHEMA_SURFACE'),
    queue: read('QUEUE_SURFACE'),
  };
}

export function loadHttpOperations(root) {
  return JSON.parse(
    readFileSync(join(root, 'packages/contracts/src/http-operations.json'), 'utf8'),
  );
}

export function buildCatalogOperationsSource(operations) {
  return `import type { HttpOperation } from './catalog.js';\n\nexport const HTTP_OPERATIONS: readonly HttpOperation[] = [\n${operations.map((operation) => `  ${JSON.stringify(operation)},`).join('\n')}\n];\n`;
}

export function ensureContractsBuilt(root) {
  execSync('pnpm exec tsc -b packages/contracts', {
    cwd: root,
    stdio: 'pipe',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
}

export async function loadContractSource(root) {
  const operations = loadHttpOperations(root);
  const catalogSource = readFileSync(join(root, 'packages/contracts/src/catalog.ts'), 'utf8');
  const catalog = {
    operations,
    ...readCatalogConstants(catalogSource),
  };
  ensureContractsBuilt(root);
  const registryUrl = pathToFileURL(join(root, 'packages/contracts/dist/schema/registry.js')).href;
  const registryMod = await import(registryUrl);
  const schemaRegistry = registryMod.CONTRACT_SCHEMA_REGISTRY;
  const catalogSchemaNames = registryMod.expandCatalogSchemaNames(
    new Set([
      'AgentDbError',
      'HealthResponse',
      'ReadyResponse',
      'VersionResponse',
      ...operations.flatMap((operation) => [
        operation.response,
        ...(operation.request ? [operation.request] : []),
      ]),
    ]),
  );
  for (const name of catalogSchemaNames) {
    if (!schemaRegistry[name]) {
      throw new Error(`CONTRACT_SCHEMA_REGISTRY missing catalog schema ${name}`);
    }
  }
  return { catalog, schemaRegistry, catalogSchemaNames };
}
