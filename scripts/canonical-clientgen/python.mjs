import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { digestShadowTree } from '../shadow-clientgen/digest.mjs';
import { SHADOW_CLIENTGEN_PATHS } from '../shadow-clientgen/paths.mjs';
import { SHADOW_CLIENTGEN_PINS } from '../shadow-clientgen/pins.mjs';
import { generatePythonShadowClient } from '../shadow-clientgen/python.mjs';

const root = SHADOW_CLIENTGEN_PATHS.repoRoot;
const markerName = 'AGENTDB_CLIENT_CANDIDATE.json';
export const CANONICAL_PYTHON_PATH = join(root, 'clients', 'python-canonical');
export const CANONICAL_PYTHON_PINS = {
  ...SHADOW_CLIENTGEN_PINS,
  pythonPackageVersion: '0.2.0',
};

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function assertManagedOutput() {
  const output = resolve(CANONICAL_PYTHON_PATH);
  const clients = resolve(root, 'clients');
  if (!output.startsWith(`${clients}${sep}`) || output === resolve(root, 'clients/python')) {
    throw new Error('canonical output must be a separate clients subdirectory');
  }
  if (existsSync(output)) {
    const marker = join(output, markerName);
    if (!existsSync(marker) || JSON.parse(readFileSync(marker, 'utf8')).kind !== 'candidate') {
      throw new Error('refusing to replace an unmarked canonical client directory');
    }
  }
  return output;
}

function provenance(sourceDir) {
  const spec = JSON.parse(readFileSync(SHADOW_CLIENTGEN_PATHS.inputOpenApi, 'utf8'));
  return {
    kind: 'candidate',
    publisher: 'AgentDb',
    distribution: 'agentdb-client',
    importPackage: 'agentdb_client',
    packageVersion: CANONICAL_PYTHON_PINS.pythonPackageVersion,
    apiVersion: spec.info.version,
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim(),
    openApiSha256: sha256(SHADOW_CLIENTGEN_PATHS.inputOpenApi),
    generator: `openapitools/openapi-generator-cli:v${CANONICAL_PYTHON_PINS.openapiGeneratorVersion}`,
    templatesSha256: digestShadowTree(SHADOW_CLIENTGEN_PATHS.pythonTemplates),
    generatorSupportSha256: digestShadowTree(join(root, 'scripts', 'shadow-clientgen')),
    generatedPackageSha256: digestShadowTree(join(sourceDir, 'agentdb_client')),
    publication: 'Unpublished candidate; requires compatibility and release gates.',
  };
}

function typeEmptyClaimResponse(sourceDir) {
  const spec = JSON.parse(readFileSync(SHADOW_CLIENTGEN_PATHS.inputOpenApi, 'utf8'));
  if (!spec.paths?.['/v1/worker/claims']?.post?.responses?.['204']) {
    throw new Error('claim operation must declare its empty 204 response');
  }
  const path = join(sourceDir, 'agentdb_client', 'api', 'pool_worker_api.py');
  let source = readFileSync(path, 'utf8');
  for (const [current, replacement] of [
    [
      ') -> ClaimResource:\n        """claim_work',
      ') -> Optional[ClaimResource]:\n        """claim_work',
    ],
    [
      ') -> ApiResponse[ClaimResource]:\n        """claim_work',
      ') -> ApiResponse[Optional[ClaimResource]]:\n        """claim_work',
    ],
  ]) {
    if (source.split(current).length !== 2) throw new Error('unexpected generated claim signature');
    source = source.replace(current, replacement);
  }
  writeFileSync(path, source);
  const modelPath = join(sourceDir, 'agentdb_client', 'models', 'queue_delivery_claim.py');
  writeFileSync(modelPath, `${readFileSync(modelPath, 'utf8').trimEnd()}\n`);
}

export async function generateCanonicalPythonClient(options = {}) {
  const output = assertManagedOutput();
  const expectedSpec = sha256(SHADOW_CLIENTGEN_PATHS.inputOpenApi);
  const generated = await generatePythonShadowClient({
    pins: CANONICAL_PYTHON_PINS,
    outputDir: join(SHADOW_CLIENTGEN_PATHS.shadowRoot, 'canonical-python'),
    quiet: options.quiet,
  });
  if (sha256(SHADOW_CLIENTGEN_PATHS.inputOpenApi) !== expectedSpec) {
    throw new Error('OpenAPI changed during generation; retry against the final contract');
  }
  typeEmptyClaimResponse(generated.outputDir);
  const manifest = provenance(generated.outputDir);
  // This fixed, marker-checked directory contains generated files only.
  if (existsSync(output)) rmSync(output, { recursive: true });
  mkdirSync(output, { recursive: true });
  for (const name of [
    'agentdb_client',
    'pyproject.toml',
    'setup.py',
    'setup.cfg',
    'requirements.txt',
  ]) {
    cpSync(join(generated.outputDir, name), join(output, name), { recursive: true });
  }
  const marker = `${JSON.stringify(manifest, null, 2)}\n`;
  writeFileSync(join(output, markerName), marker);
  writeFileSync(join(output, 'agentdb_client', 'candidate.json'), marker);
  writeFileSync(join(output, 'MANIFEST.in'), 'include agentdb_client/candidate.json\n');
  writeFileSync(join(output, '.gitignore'), '/build/\n/*.egg-info/\n');
  writeFileSync(
    join(output, 'README.md'),
    [
      '# AgentDb Python client candidate',
      '',
      'Generated from authoritative `docs/openapi.json` using the pinned standard generator.',
      'Package: `agentdb-client==0.2.0`; import: `agentdb_client`.',
      'Unpublished candidate. This does not assert that the production release gates have passed.',
      'Regenerate with `node scripts/generate-python-client.mjs` from the repository root.',
      'See `docs/python-client-candidate.md` for verification and Runtime integration.',
      '',
    ].join('\n'),
  );
  return { outputDir: output, ...manifest };
}
