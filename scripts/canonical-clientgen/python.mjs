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
  pythonPackageVersion: '0.2.22',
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

function typeEmptyClaimResponses(sourceDir) {
  const spec = JSON.parse(readFileSync(SHADOW_CLIENTGEN_PATHS.inputOpenApi, 'utf8'));
  for (const [route, file, method, model] of [
    ['/v1/worker/claims', 'pool_worker_api.py', 'claim_work', 'ClaimResource'],
    [
      '/v1/action-reviews/claims',
      'client_api.py',
      'claim_action_review',
      'ActionReviewClaimResource',
    ],
    [
      '/v1/mailbox-sources/{sourceId}/scan-claims',
      'client_api.py',
      'claim_mailbox_scan',
      'MailboxScanClaim',
    ],
    [
      '/v1/mailbox-sources/{sourceId}/attachment-claims',
      'client_api.py',
      'claim_mailbox_attachment',
      'MailboxAttachmentClaim',
    ],
  ]) {
    if (!spec.paths?.[route]?.post?.responses?.['204']) {
      throw new Error(`${route} must declare its empty 204 response`);
    }
    const path = join(sourceDir, 'agentdb_client', 'api', file);
    let source = readFileSync(path, 'utf8');
    for (const [current, replacement] of [
      [`) -> ${model}:\n        """${method}`, `) -> Optional[${model}]:\n        """${method}`],
      [
        `) -> ApiResponse[${model}]:\n        """${method}`,
        `) -> ApiResponse[Optional[${model}]]:\n        """${method}`,
      ],
    ]) {
      if (source.split(current).length !== 2) {
        throw new Error(`unexpected generated ${method} signature`);
      }
      source = source.replace(current, replacement);
    }
    writeFileSync(path, source);
  }
  for (const file of ['claim_resource.py', 'queue_delivery_claim.py']) {
    const path = join(sourceDir, 'agentdb_client', 'models', file);
    const source = readFileSync(path, 'utf8');
    const marker = '    token: Annotated[str, Field(min_length=64, strict=True, max_length=64)]';
    if (source.split(marker).length !== 2) throw new Error(`unexpected ${file} token field`);
    writeFileSync(path, `${source.replace(marker, `${marker} = Field(repr=False)`).trimEnd()}\n`);
  }
  for (const file of [
    'action_review_claim_resource.py',
    'action_review_decision_request.py',
    'admit_mailbox_attachment_request.py',
    'complete_mailbox_attachment_request.py',
    'complete_mailbox_scan_request.py',
    'mailbox_attachment_claim.py',
    'mailbox_attachment_result.py',
    'mailbox_attachment_target.py',
    'mailbox_heartbeat_request.py',
    'mailbox_heartbeat_result.py',
    'mailbox_scan_claim.py',
    'mailbox_scan_result.py',
    'mailbox_source_resource.py',
    'register_mailbox_source_request.py',
  ]) {
    const path = join(sourceDir, 'agentdb_client', 'models', file);
    writeFileSync(path, `${readFileSync(path, 'utf8').trimEnd()}\n`);
  }
  for (const file of [
    'client_api.py',
    'attempt_api.py',
    'pool_worker_api.py',
    'platform_admin_api.py',
  ]) {
    const clientPath = join(sourceDir, 'agentdb_client', 'api', file);
    writeFileSync(clientPath, readFileSync(clientPath, 'utf8').replace(/[ \t]+$/gm, ''));
  }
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
  typeEmptyClaimResponses(generated.outputDir);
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
      `Package: \`agentdb-client==${CANONICAL_PYTHON_PINS.pythonPackageVersion}\`; import: \`agentdb_client\`.`,
      'Unpublished candidate. This does not assert that the production release gates have passed.',
      'Regenerate with `node scripts/generate-python-client.mjs` from the repository root.',
      'See `docs/python-client-candidate.md` for verification and Runtime integration.',
      '',
    ].join('\n'),
  );
  return { outputDir: output, ...manifest };
}
