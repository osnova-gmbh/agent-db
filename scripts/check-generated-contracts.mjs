import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateContractArtifacts } from './generate-contracts.mjs';
import { MANIFEST_PATHS } from './generate-contracts/manifest.mjs';
import { checkNamingRules } from './generate-naming.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export function assertGeneratedFiles(root, scratch) {
  for (const path of [
    'docs/openapi.json',
    'packages/sdk/src/generated.ts',
    'clients/python/agentdb/generated.py',
    'clients/python/agentdb/__init__.py',
    'packages/contracts/src/catalog-operations.ts',
    ...MANIFEST_PATHS,
  ]) {
    if (!readFileSync(join(root, path)).equals(readFileSync(join(scratch, path)))) {
      throw new Error(`generated contract drifted from ${path}`);
    }
  }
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
  const scratch = mkdtempSync(join(tmpdir(), 'agentdb-contracts-'));
  try {
    const generated = await generateContractArtifacts(root, scratch);
    checkClientPackageVersions(root, generated.catalog.sdk);
    assertGeneratedFiles(root, scratch);
    const { digest, sdkDigest, pythonDigest } = generated;
    return { ok: true, digest, sdkDigest, pythonDigest };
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
