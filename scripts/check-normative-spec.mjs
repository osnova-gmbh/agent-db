import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXPECTED_VERSION = '1.1';
const EXPECTED_CONSOLIDATED_DATE = '2026-08-25';

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function validateSpecificationProvenance(repoRoot, options = {}) {
  const manifestPath = join(repoRoot, 'docs', 'normative-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const canonical = manifest.canonicalSpecification;

  if (!canonical || typeof canonical !== 'object') {
    throw new Error('provenance manifest must define canonicalSpecification');
  }
  if (canonical.version !== EXPECTED_VERSION) {
    throw new Error(
      `canonical version mismatch: expected ${EXPECTED_VERSION}, got ${canonical.version}`,
    );
  }
  if (canonical.lastConsolidated !== EXPECTED_CONSOLIDATED_DATE) {
    throw new Error(
      `canonical consolidation date mismatch: expected ${EXPECTED_CONSOLIDATED_DATE}, got ${canonical.lastConsolidated}`,
    );
  }
  if (!/^[a-f0-9]{64}$/.test(canonical.sha256)) {
    throw new Error('canonical sha256 must be a lowercase 64-character hex digest');
  }

  const canonicalPath = join(repoRoot, canonical.path);
  const canonicalBytes = await readFile(canonicalPath);
  const actualHash = sha256(canonicalBytes);
  if (actualHash !== canonical.sha256) {
    throw new Error(`canonical checksum mismatch: expected ${canonical.sha256}, got ${actualHash}`);
  }

  const canonicalText = canonicalBytes.toString('utf8');
  if (!canonicalText.includes('**Version:** 1.1')) {
    throw new Error('canonical specification does not declare version 1.1');
  }
  if (!canonicalText.includes('**Status:** Canonical specification')) {
    throw new Error('canonical specification does not declare canonical status');
  }

  if (options.compareOrigin) {
    const originRoot = options.originRoot ?? process.env.COGIT_CORE_ROOT;
    if (!originRoot) {
      throw new Error('--compare-origin requires COGIT_CORE_ROOT');
    }
    const originBytes = await readFile(join(originRoot, canonical.sourcePath));
    const originHash = sha256(originBytes);
    if (originHash !== actualHash) {
      throw new Error(`canonical origin mismatch: local ${actualHash}, origin ${originHash}`);
    }
  }

  return {
    path: canonical.path,
    version: canonical.version,
    sha256: actualHash,
  };
}

// Compatibility export for archived tooling. Specification 1.1 provenance is
// verified here, but docs/agentdb-build-spec.md controls implementation scope.
export const validateNormativeSpecification = validateSpecificationProvenance;

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isMain) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const result = await validateSpecificationProvenance(repoRoot, {
    compareOrigin: process.argv.includes('--compare-origin'),
  });
  console.log(`specification provenance ok: v${result.version} ${result.sha256} ${result.path}`);
}
