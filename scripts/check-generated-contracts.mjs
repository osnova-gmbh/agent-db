import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateContractArtifacts } from './generate-contracts.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function checkGeneratedContracts(root = repoRoot) {
  const committedOpenapi = readFileSync(join(root, 'docs/openapi.json'), 'utf8');
  const committedSdk = readFileSync(join(root, 'packages/sdk/src/generated.ts'), 'utf8');
  const committedOperations = readFileSync(
    join(root, 'packages/contracts/src/catalog-operations.ts'),
    'utf8',
  );
  const scratch = mkdtempSync(join(tmpdir(), 'agentdb-contracts-'));
  try {
    const generated = generateContractArtifacts(root, scratch);
    if (generated.encoded !== committedOpenapi) {
      throw new Error('generated OpenAPI drifted from docs/openapi.json');
    }
    if (generated.sdk !== committedSdk) {
      throw new Error('generated SDK drifted from packages/sdk/src/generated.ts');
    }
    if (generated.operationsSource !== committedOperations) {
      throw new Error('generated catalog operations drifted');
    }
    const digest = sha256(committedOpenapi);
    const manifest = JSON.parse(readFileSync(join(root, 'docs/release-manifest.json'), 'utf8'));
    if (manifest.components.openapi !== digest) {
      throw new Error('release-manifest openapi digest does not match generated OpenAPI');
    }
    if (manifest.components.sdk !== generated.catalog.sdk) {
      throw new Error('release-manifest sdk surface does not match catalog');
    }
    if (manifest.components.product !== generated.catalog.product) {
      throw new Error('release-manifest product does not match catalog');
    }
    if (manifest.components.api !== generated.catalog.api) {
      throw new Error('release-manifest api does not match catalog');
    }
    return { ok: true, digest };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  try {
    const result = checkGeneratedContracts();
    process.stdout.write(`generated contracts ok digest=${result.digest}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  }
}
