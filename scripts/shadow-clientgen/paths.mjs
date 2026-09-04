import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(moduleDir, '../..');

export const SHADOW_CLIENTGEN_PATHS = {
  repoRoot,
  inputOpenApi: join(repoRoot, 'docs/openapi.json'),
  shadowRoot: join(repoRoot, '.shadow-clientgen'),
  pythonOutput: join(repoRoot, '.shadow-clientgen/python'),
  typescriptOutput: join(repoRoot, '.shadow-clientgen/typescript'),
  typescriptGenerated: join(repoRoot, '.shadow-clientgen/typescript/src/generated'),
  vendorRoot: join(repoRoot, 'vendor/shadow-clientgen'),
  pythonVendor: join(repoRoot, 'vendor/shadow-clientgen/python'),
  pythonTemplates: join(repoRoot, 'vendor/shadow-clientgen/python/templates'),
  typescriptVendor: join(repoRoot, 'vendor/shadow-clientgen/typescript'),
  typescriptRuntime: join(repoRoot, 'vendor/shadow-clientgen/typescript/runtime.ts'),
  protectedOutputs: [
    join(repoRoot, 'packages/sdk/src/generated.ts'),
    join(repoRoot, 'clients/python/agentdb/generated.py'),
    join(repoRoot, 'clients/python/agentdb/__init__.py'),
    join(repoRoot, 'docs/openapi.json'),
    join(repoRoot, 'docs/release-manifest.json'),
    join(repoRoot, 'packages/platform-runtime/src/release-manifest.ts'),
  ],
};

export function assertShadowOutputPath(outputPath) {
  const normalized = resolve(outputPath);
  const shadowRoot = resolve(SHADOW_CLIENTGEN_PATHS.shadowRoot);
  if (normalized === shadowRoot) {
    throw new Error(`shadow output must be a descendant of ${shadowRoot}, got ${normalized}`);
  }
  if (normalized.startsWith(`${shadowRoot}${sep}`)) {
    return normalized;
  }
  throw new Error(`shadow output must stay under ${shadowRoot}, got ${normalized}`);
}
