import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { withDisposableDirectory } from './cleanup.mjs';
import { readShadowClientMarker, writeTypeScriptShadowMarker } from './markers.mjs';
import { normalizeLfTree } from './normalize.mjs';
import { hasShadowClientMarker, withShadowOutput } from './output-guard.mjs';
import { SHADOW_CLIENTGEN_PINS } from './pins.mjs';
import { assertShadowOutputPath, SHADOW_CLIENTGEN_PATHS } from './paths.mjs';

const requireFromRepo = createRequire(join(SHADOW_CLIENTGEN_PATHS.repoRoot, 'package.json'));

function resolveSwaggerTypescriptApiBin() {
  try {
    return requireFromRepo.resolve('swagger-typescript-api/cli');
  } catch {
    throw new Error(
      'swagger-typescript-api is not installed. Run: pnpm add -D swagger-typescript-api@13.2.15',
    );
  }
}

function assertShadowInputOpenApi(inputOpenApi) {
  if (inputOpenApi !== SHADOW_CLIENTGEN_PATHS.inputOpenApi) {
    throw new Error(`shadow typescript generation must use ${SHADOW_CLIENTGEN_PATHS.inputOpenApi}`);
  }
}

function spawnOrThrow(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status}): ${result.stderr || result.stdout}`,
    );
  }
  return result;
}

export function buildTypeScriptShadowGenerationCommand(options = {}) {
  const pins = options.pins ?? SHADOW_CLIENTGEN_PINS;
  const inputOpenApi = options.inputOpenApi ?? SHADOW_CLIENTGEN_PATHS.inputOpenApi;
  const outputDir = assertShadowOutputPath(
    options.outputDir ?? SHADOW_CLIENTGEN_PATHS.typescriptOutput,
  );
  const generatedDir = options.generatedDir ?? join(outputDir, 'src/generated');
  const swaggerTypescriptApiBin = resolveSwaggerTypescriptApiBin();
  const staArgs = [
    swaggerTypescriptApiBin,
    'generate',
    '--path',
    inputOpenApi,
    '--output',
    generatedDir,
    '--modular',
    '--module-name-first-tag',
    '--extract-request-params',
    '--extract-request-body',
    '--extract-enums',
    '--responses',
    '--single-http-client',
    '--generate-union-enums',
    '--sort-types',
    '--sort-routes',
    '--silent',
  ];
  return { inputOpenApi, outputDir, generatedDir, swaggerTypescriptApiBin, staArgs, pins };
}

function writeTypeScriptIndex(outputDir, generatedDir, pins) {
  const generatedFiles = readdirSync(generatedDir)
    .filter(
      (name) => name.endsWith('.ts') && name !== 'http-client.ts' && name !== 'data-contracts.ts',
    )
    .sort();

  const moduleExports = generatedFiles
    .map((file) => {
      const moduleName = file.replace(/\.ts$/, '');
      return `export { ${moduleName} } from './generated/${moduleName}.js';`;
    })
    .join('\n');

  writeFileSync(
    join(outputDir, 'src/index.ts'),
    `// AgentDb shadow client (${pins.typescriptPackage})
export const SDK_PACKAGE_NAME = '${pins.typescriptPackage}' as const;
export const SDK_PACKAGE_VERSION = '${pins.typescriptPackageVersion}' as const;
export const SDK_PUBLISHER = '${pins.publisher}' as const;

export * from './runtime.js';
export * from './generated/data-contracts.js';
export { HttpClient, ContentType } from './generated/http-client.js';
${moduleExports}
`,
  );
}

function writeTypeScriptPackageJson(outputDir, pins) {
  writeFileSync(
    join(outputDir, 'package.json'),
    `${JSON.stringify(
      {
        name: pins.typescriptPackage,
        version: pins.typescriptPackageVersion,
        private: true,
        type: 'module',
        description: 'AgentDb shadow TypeScript client generated from docs/openapi.json',
        repository: { type: 'git', url: pins.repositoryUrl },
      },
      null,
      2,
    )}\n`,
  );
}

export async function generateTypeScriptShadowClient(options = {}) {
  const pins = options.pins ?? SHADOW_CLIENTGEN_PINS;
  const outputDir = assertShadowOutputPath(
    options.outputDir ?? SHADOW_CLIENTGEN_PATHS.typescriptOutput,
  );
  const inputOpenApi = options.inputOpenApi ?? SHADOW_CLIENTGEN_PATHS.inputOpenApi;

  assertShadowInputOpenApi(inputOpenApi);
  if (!existsSync(inputOpenApi)) {
    throw new Error(`missing OpenAPI input: ${inputOpenApi}`);
  }

  return withShadowOutput(outputDir, async () =>
    withDisposableDirectory('agentdb-shadow-ts-', async (stagingDir) => {
      const generatedDir = join(stagingDir, 'src/generated');
      mkdirSync(generatedDir, { recursive: true });

      const command = buildTypeScriptShadowGenerationCommand({
        pins,
        inputOpenApi,
        outputDir,
        generatedDir,
      });

      spawnOrThrow(process.execPath, command.staArgs, {
        cwd: SHADOW_CLIENTGEN_PATHS.repoRoot,
        stdio: options.quiet ? 'pipe' : 'inherit',
      });

      cpSync(SHADOW_CLIENTGEN_PATHS.typescriptRuntime, join(stagingDir, 'src/runtime.ts'));
      writeTypeScriptIndex(stagingDir, generatedDir, pins);
      writeTypeScriptPackageJson(stagingDir, pins);
      normalizeLfTree(stagingDir);
      writeTypeScriptShadowMarker(stagingDir, pins);

      mkdirSync(dirname(outputDir), { recursive: true });
      cpSync(stagingDir, outputDir, { recursive: true });
      return { outputDir, command, pins };
    }),
  );
}

export function typescriptShadowClientGenerated(
  outputDir = SHADOW_CLIENTGEN_PATHS.typescriptOutput,
) {
  const resolved = assertShadowOutputPath(outputDir);
  return (
    existsSync(join(resolved, 'src/generated/http-client.ts')) && hasShadowClientMarker(resolved)
  );
}

export function readShadowTypeScriptMarker(outputDir = SHADOW_CLIENTGEN_PATHS.typescriptOutput) {
  return readShadowClientMarker(assertShadowOutputPath(outputDir));
}
