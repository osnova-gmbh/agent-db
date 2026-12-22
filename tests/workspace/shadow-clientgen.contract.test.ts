import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  SHADOW_CLIENTGEN_PATHS,
  digestShadowTree,
  dockerAvailable,
  generateTypeScriptShadowClient,
  generatePythonShadowClient,
  hasShadowClientMarker,
  normalizeLfTree,
  pythonShadowClientGenerated,
  readShadowTypeScriptMarker,
  typescriptShadowClientGenerated,
} from '../../scripts/shadow-clientgen/index.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const runIntegration = process.env.SHADOW_CLIENTGEN_INTEGRATION === '1';
const shadowRoot = join(repoRoot, '.shadow-clientgen');

const testOutputDirs = [
  join(shadowRoot, 'typescript-contract-test'),
  join(shadowRoot, 'typescript-determinism-a'),
  join(shadowRoot, 'typescript-determinism-b'),
  join(shadowRoot, 'python-contract-test'),
  join(shadowRoot, 'python-determinism-a'),
  join(shadowRoot, 'python-determinism-b'),
  join(shadowRoot, 'typescript-failure-test'),
];

afterAll(() => {
  for (const dir of testOutputDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('shadow clientgen integration', () => {
  it('generates TypeScript shadow client from docs/openapi.json only', async () => {
    const outputDir = join(shadowRoot, 'typescript-contract-test');
    await generateTypeScriptShadowClient({ outputDir, quiet: true });

    expect(typescriptShadowClientGenerated(outputDir)).toBe(true);
    const marker = readShadowTypeScriptMarker(outputDir);
    expect(marker.publisher).toBe('AgentDb');
    expect(marker.packageName).toBe('@agentdb/sdk');
    expect(marker.packageVersion).toBe('0.2.0-shadow.0');

    const indexSource = readFileSync(join(outputDir, 'src/index.ts'), 'utf8');
    expect(indexSource).toContain("SDK_PACKAGE_NAME = '@agentdb/sdk'");
    expect(indexSource).toContain("SDK_PACKAGE_VERSION = '0.2.0-shadow.0'");
    expect(indexSource).toContain("SDK_PUBLISHER = 'AgentDb'");
    expect(existsSync(join(outputDir, 'src/generated/http-client.ts'))).toBe(true);

    const packageJson = JSON.parse(readFileSync(join(outputDir, 'package.json'), 'utf8'));
    expect(packageJson.name).toBe('@agentdb/sdk');
    expect(packageJson.version).toBe('0.2.0-shadow.0');
    expect(packageJson.private).toBe(true);

    for (const protectedPath of SHADOW_CLIENTGEN_PATHS.protectedOutputs) {
      expect(protectedPath).not.toBe(join(outputDir, 'src/index.ts'));
    }
  });

  it('produces deterministic TypeScript shadow trees across repeated generation', async () => {
    const firstDir = join(shadowRoot, 'typescript-determinism-a');
    const secondDir = join(shadowRoot, 'typescript-determinism-b');

    await generateTypeScriptShadowClient({ outputDir: firstDir, quiet: true });
    await generateTypeScriptShadowClient({ outputDir: secondDir, quiet: true });
    normalizeLfTree(firstDir);
    normalizeLfTree(secondDir);

    expect(digestShadowTree(firstDir)).toBe(digestShadowTree(secondDir));
  });

  it('generates Python shadow client via disposable docker container', async () => {
    if (!(runIntegration && dockerAvailable())) {
      expect(runIntegration && dockerAvailable()).toBe(false);
      return;
    }
    const outputDir = join(shadowRoot, 'python-contract-test');
    const result = await generatePythonShadowClient({ outputDir, quiet: true });

    expect(result.containerName).toMatch(/^agentdb-clientgen-python-[0-9a-f]{8}$/);
    expect(pythonShadowClientGenerated(outputDir)).toBe(true);
    const marker = JSON.parse(readFileSync(join(outputDir, 'AGENTDB_SHADOW_CLIENT.json'), 'utf8'));
    expect(marker.publisher).toBe('AgentDb');
    expect(marker.distribution).toBe('agentdb-client');
    expect(marker.importPackage).toBe('agentdb_client');
    expect(marker.packageVersion).toBe('0.2.0.dev0');
    expect(existsSync(join(outputDir, 'agentdb_client/api'))).toBe(true);
  }, 120_000);

  it('produces deterministic Python shadow trees across repeated generation', async () => {
    if (!(runIntegration && dockerAvailable())) {
      expect(runIntegration && dockerAvailable()).toBe(false);
      return;
    }
    const firstDir = join(shadowRoot, 'python-determinism-a');
    const secondDir = join(shadowRoot, 'python-determinism-b');

    await generatePythonShadowClient({ outputDir: firstDir, quiet: true });
    await generatePythonShadowClient({ outputDir: secondDir, quiet: true });
    normalizeLfTree(firstDir);
    normalizeLfTree(secondDir);

    expect(digestShadowTree(firstDir)).toBe(digestShadowTree(secondDir));
  }, 240_000);
});

describe('shadow clientgen failure hygiene', () => {
  it('does not leave a completion marker when shadow output generation fails', async () => {
    const outputDir = join(shadowRoot, 'typescript-failure-test');
    const { withShadowOutput } = await import('../../scripts/shadow-clientgen/index.mjs');

    await expect(
      withShadowOutput(outputDir, async () => {
        mkdirSync(join(outputDir, 'src'), { recursive: true });
        writeFileSync(join(outputDir, 'partial.txt'), 'x');
        throw new Error('generation failed');
      }),
    ).rejects.toThrow('generation failed');

    expect(existsSync(outputDir)).toBe(false);
    expect(hasShadowClientMarker(outputDir)).toBe(false);
  });
});
