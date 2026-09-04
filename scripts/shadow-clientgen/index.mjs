import { dockerAvailable } from './cleanup.mjs';
import { generatePythonShadowClient } from './python.mjs';
import { SHADOW_CLIENTGEN_PINS } from './pins.mjs';
import { SHADOW_CLIENTGEN_PATHS } from './paths.mjs';
import { generateTypeScriptShadowClient } from './typescript.mjs';

export { SHADOW_CLIENTGEN_PINS } from './pins.mjs';
export { SHADOW_CLIENTGEN_PATHS, assertShadowOutputPath } from './paths.mjs';
export {
  buildPythonShadowGenerationCommand,
  generatePythonShadowClient,
  listPythonShadowApiFiles,
  pythonShadowClientGenerated,
} from './python.mjs';
export {
  buildTypeScriptShadowGenerationCommand,
  generateTypeScriptShadowClient,
  readShadowTypeScriptMarker,
  typescriptShadowClientGenerated,
} from './typescript.mjs';
export { buildPythonGeneratorYaml, buildDockerPythonGeneratePlan } from './python-config.mjs';
export {
  createDisposableDockerContainerName,
  dockerAvailable,
  removeDockerContainer,
  withDisposableDirectory,
  withDockerContainer,
} from './cleanup.mjs';
export { digestShadowTree } from './digest.mjs';
export { hasShadowClientMarker, withShadowOutput } from './output-guard.mjs';
export { normalizeLfFile, normalizeLfTree } from './normalize.mjs';

export async function generateShadowClients(options = {}) {
  const targets = options.targets ?? ['python', 'typescript'];
  const results = {};

  if (targets.includes('typescript')) {
    results.typescript = await generateTypeScriptShadowClient(options);
  }

  if (targets.includes('python')) {
    if (!dockerAvailable()) {
      throw new Error(
        'docker is required for shadow python generation (openapitools/openapi-generator-cli)',
      );
    }
    results.python = await generatePythonShadowClient(options);
  }

  return {
    inputOpenApi: SHADOW_CLIENTGEN_PATHS.inputOpenApi,
    pins: options.pins ?? SHADOW_CLIENTGEN_PINS,
    results,
  };
}
