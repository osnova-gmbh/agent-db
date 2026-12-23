import { mkdtempSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SHADOW_CLIENTGEN_PINS,
  SHADOW_CLIENTGEN_PATHS,
  assertShadowOutputPath,
  buildDockerPythonGeneratePlan,
  buildPythonGeneratorYaml,
  buildPythonShadowGenerationCommand,
  buildTypeScriptShadowGenerationCommand,
  createDisposableDockerContainerName,
  digestShadowTree,
  generatePythonShadowClient,
  generateTypeScriptShadowClient,
  normalizeLfFile,
  withDisposableDirectory,
  withShadowOutput,
} from '../../scripts/shadow-clientgen/index.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('shadow clientgen pins and paths', () => {
  it('locks pinned generator versions and canonical package names', () => {
    expect(SHADOW_CLIENTGEN_PINS.openapiGeneratorVersion).toBe('7.16.0');
    expect(SHADOW_CLIENTGEN_PINS.swaggerTypescriptApiVersion).toBe('13.2.15');
    expect(SHADOW_CLIENTGEN_PINS.pythonDistribution).toBe('agentdb-client');
    expect(SHADOW_CLIENTGEN_PINS.pythonImportPackage).toBe('agentdb_client');
    expect(SHADOW_CLIENTGEN_PINS.pythonPackageVersion).toBe('0.2.0.dev0');
    expect(SHADOW_CLIENTGEN_PINS.typescriptPackage).toBe('@agentdb/sdk');
    expect(SHADOW_CLIENTGEN_PINS.typescriptPackageVersion).toBe('0.2.0-shadow.0');
    expect(SHADOW_CLIENTGEN_PINS.publisher).toBe('AgentDb');
    expect(SHADOW_CLIENTGEN_PINS.repositoryUrl).toBe('https://github.com/osnova-gmbh/agent-db');
    expect(SHADOW_CLIENTGEN_PINS.dockerPythonContainerPrefix).toBe('agentdb-clientgen-python');
  });

  it('uses committed docs/openapi.json as the only OpenAPI authority', () => {
    expect(SHADOW_CLIENTGEN_PATHS.inputOpenApi).toBe(join(repoRoot, 'docs/openapi.json'));
    expect(buildPythonShadowGenerationCommand().inputOpenApi).toBe(
      SHADOW_CLIENTGEN_PATHS.inputOpenApi,
    );
    expect(buildTypeScriptShadowGenerationCommand().inputOpenApi).toBe(
      SHADOW_CLIENTGEN_PATHS.inputOpenApi,
    );
  });

  it('keeps shadow outputs under .shadow-clientgen and away from canonical clients', () => {
    expect(SHADOW_CLIENTGEN_PATHS.pythonOutput).toBe(join(repoRoot, '.shadow-clientgen/python'));
    expect(SHADOW_CLIENTGEN_PATHS.typescriptOutput).toBe(
      join(repoRoot, '.shadow-clientgen/typescript'),
    );
    for (const protectedPath of SHADOW_CLIENTGEN_PATHS.protectedOutputs) {
      expect(protectedPath.startsWith(SHADOW_CLIENTGEN_PATHS.shadowRoot)).toBe(false);
    }
    expect(() => assertShadowOutputPath(join(repoRoot, 'packages/sdk/src/generated.ts'))).toThrow(
      /shadow output must stay under/,
    );
    expect(assertShadowOutputPath(SHADOW_CLIENTGEN_PATHS.pythonOutput)).toBe(
      SHADOW_CLIENTGEN_PATHS.pythonOutput,
    );
    expect(() => assertShadowOutputPath(SHADOW_CLIENTGEN_PATHS.shadowRoot)).toThrow(
      /must be a descendant of/,
    );
  });

  it('vendors Cogit python templates without referencing cogit-core at runtime', () => {
    expect(existsSync(SHADOW_CLIENTGEN_PATHS.pythonTemplates)).toBe(true);
    expect(existsSync(join(SHADOW_CLIENTGEN_PATHS.pythonTemplates, 'configuration.mustache'))).toBe(
      true,
    );
    expect(existsSync(SHADOW_CLIENTGEN_PATHS.typescriptRuntime)).toBe(true);
  });
});

describe('shadow clientgen deterministic command/config', () => {
  it('builds stable Python generator yaml for AgentDb canonical names', () => {
    const yaml = buildPythonGeneratorYaml();
    expect(yaml).toContain('inputSpec: /tmp/openapi.json');
    expect(yaml).toContain('outputDir: /tmp/out');
    expect(yaml).toContain('packageName: agentdb_client');
    expect(yaml).toContain('projectName: agentdb-client');
    expect(yaml).toContain('packageVersion: 0.2.0.dev0');
    expect(yaml).toContain('packageUrl: https://github.com/osnova-gmbh/agent-db');
    expect(yaml).toContain('hideGenerationTimestamp: "true"');
    expect(yaml).toContain('AgentDb shadow Python client generator configuration');
    expect(yaml).not.toContain('cogit-core');
    expect(yaml).not.toContain('0.2.0-shadow');
  });

  it('builds a pinned docker plan for openapi-generator-cli 7.16.0', () => {
    const plan = buildDockerPythonGeneratePlan({
      containerName: 'agentdb-clientgen-python-deadbeef',
      image: 'openapitools/openapi-generator-cli:v7.16.0',
      stagingDir: '/tmp/stage',
    });
    expect(plan.image).toBe('openapitools/openapi-generator-cli:v7.16.0');
    expect(plan.createArgs).toEqual([
      'create',
      '--name',
      'agentdb-clientgen-python-deadbeef',
      '--network=none',
      '--pull=never',
      '--cpus=1',
      '--memory=1g',
      '--memory-swap=1g',
      'openapitools/openapi-generator-cli:v7.16.0',
      'generate',
      '-g',
      'python',
      '-i',
      '/tmp/openapi.json',
      '-o',
      '/tmp/out',
      '-c',
      '/tmp/openapi-generator.yaml',
      '-t',
      '/tmp/templates',
      '--skip-validate-spec',
    ]);
  });

  it('assigns a unique disposable docker container name per invocation', () => {
    const first = buildPythonShadowGenerationCommand();
    const second = buildPythonShadowGenerationCommand();
    expect(first.containerName).toMatch(/^agentdb-clientgen-python-[0-9a-f]{8}$/);
    expect(second.containerName).toMatch(/^agentdb-clientgen-python-[0-9a-f]{8}$/);
    expect(first.containerName).not.toBe(second.containerName);
  });

  it('builds stable swagger-typescript-api args from docs/openapi.json', () => {
    const generatedDir = join(repoRoot, '.shadow-clientgen', 'typescript-staging', 'src/generated');
    const command = buildTypeScriptShadowGenerationCommand({ generatedDir });
    expect(command.generatedDir).toBe(generatedDir);
    expect(command.staArgs).toContain('--modular');
    expect(command.staArgs).toContain('--module-name-first-tag');
    expect(command.staArgs).toContain('--sort-routes');
    expect(command.staArgs).toContain(SHADOW_CLIENTGEN_PATHS.inputOpenApi);
    expect(command.staArgs).toContain(generatedDir);
    expect(command.staArgs[0]).toMatch(/swagger-typescript-api[\\/].*[\\/]cli\.(js|cjs)$/);
  });

  it('rejects alternate OpenAPI input for typescript generation', async () => {
    await expect(
      generateTypeScriptShadowClient({
        inputOpenApi: join(repoRoot, 'other-openapi.json'),
        outputDir: join(repoRoot, '.shadow-clientgen', 'ts-alt-input-test'),
      }),
    ).rejects.toThrow(/must use/);
  });

  it('rejects alternate OpenAPI input for python generation', async () => {
    await expect(
      generatePythonShadowClient({
        inputOpenApi: join(repoRoot, 'other-openapi.json'),
        outputDir: join(repoRoot, '.shadow-clientgen', 'py-alt-input-test'),
      }),
    ).rejects.toThrow(/must use/);
  });

  it('normalizes CRLF deterministically', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'agentdb-shadow-norm-'));
    const file = join(tempDir, 'sample.txt');
    writeFileSync(file, 'a\r\nb\r\n');
    expect(normalizeLfFile(file)).toBe(true);
    expect(normalizeLfFile(file)).toBe(false);
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('computes stable recursive digests for identical trees', () => {
    const root = mkdtempSync(join(tmpdir(), 'agentdb-shadow-digest-'));
    const left = join(root, 'left');
    const right = join(root, 'right');
    mkdirSync(join(left, 'nested'), { recursive: true });
    mkdirSync(join(right, 'nested'), { recursive: true });
    writeFileSync(join(left, 'nested', 'a.txt'), 'same\n');
    writeFileSync(join(right, 'nested', 'a.txt'), 'same\n');
    expect(digestShadowTree(left)).toBe(digestShadowTree(right));
    writeFileSync(join(right, 'nested', 'b.txt'), 'diff\n');
    expect(digestShadowTree(left)).not.toBe(digestShadowTree(right));
    rmSync(root, { recursive: true, force: true });
  });
});

describe('shadow clientgen cleanup helpers', () => {
  it('removes disposable directories on success and failure', async () => {
    let captured = '';
    await withDisposableDirectory('agentdb-shadow-cleanup-', async (dir) => {
      captured = dir;
      writeFileSync(join(dir, 'probe.txt'), 'x');
      expect(existsSync(dir)).toBe(true);
      return 'ok';
    });
    expect(existsSync(captured)).toBe(false);

    await expect(
      withDisposableDirectory('agentdb-shadow-cleanup-', async (dir) => {
        captured = dir;
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(existsSync(captured)).toBe(false);
  });

  it('creates collision-safe disposable docker container names', () => {
    const first = createDisposableDockerContainerName('agentdb-clientgen-python');
    const second = createDisposableDockerContainerName('agentdb-clientgen-python');
    expect(first).toMatch(/^agentdb-clientgen-python-[0-9a-f]{8}$/);
    expect(second).toMatch(/^agentdb-clientgen-python-[0-9a-f]{8}$/);
    expect(first).not.toBe(second);
  });

  it('documents disposable docker cleanup for only the planned container name', () => {
    const containerName = createDisposableDockerContainerName('agentdb-clientgen-python');
    const plan = buildDockerPythonGeneratePlan({
      containerName,
      image: 'openapitools/openapi-generator-cli:v7.16.0',
      stagingDir: '/tmp/stage',
    });
    expect(plan.createArgs).toContain(containerName);
    expect(plan.createArgs).not.toContain('agentdb-clientgen-python-unrelated');
  });

  it('removes partial shadow output when generation fails', async () => {
    const outputDir = join(repoRoot, '.shadow-clientgen', 'output-guard-unit-test');
    await expect(
      withShadowOutput(outputDir, async () => {
        mkdirSync(outputDir, { recursive: true });
        writeFileSync(join(outputDir, 'partial.txt'), 'x');
        throw new Error('generation failed');
      }),
    ).rejects.toThrow('generation failed');
    expect(existsSync(outputDir)).toBe(false);
  });
});
