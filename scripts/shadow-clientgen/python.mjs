import { stackLabels } from '../../packages/deployment/src/docker/naming.ts';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, sep } from 'node:path';
import {
  createDisposableDockerContainerName,
  dockerAvailable,
  withDisposableDirectory,
  withDockerContainer,
} from './cleanup.mjs';
import { normalizeLfTree } from './normalize.mjs';
import { writePythonShadowMarker } from './markers.mjs';
import { hasShadowClientMarker, withShadowOutput } from './output-guard.mjs';
import { buildDockerPythonGeneratePlan, buildPythonGeneratorYaml } from './python-config.mjs';
import { SHADOW_CLIENTGEN_PINS } from './pins.mjs';
import { assertShadowOutputPath, SHADOW_CLIENTGEN_PATHS } from './paths.mjs';

function assertShadowInputOpenApi(inputOpenApi) {
  if (inputOpenApi !== SHADOW_CLIENTGEN_PATHS.inputOpenApi) {
    throw new Error(`shadow python generation must use ${SHADOW_CLIENTGEN_PATHS.inputOpenApi}`);
  }
}

function runDocker(args, options = {}) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8',
    timeout: 300000,
    stdio: options.quiet ? 'pipe' : 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(
      `docker ${args.join(' ')} failed${result.stderr ? `: ${result.stderr.trim()}` : ''}`,
    );
  }
}

function copyIntoContainer(containerName, hostPath, containerPath) {
  const source = statSync(hostPath).isDirectory() ? `${hostPath}${sep}.` : hostPath;
  runDocker(['cp', source, `${containerName}:${containerPath}`], { quiet: true });
}

function copyOutOfContainer(containerName, containerPath, hostPath) {
  mkdirSync(dirname(hostPath), { recursive: true });
  runDocker(['cp', `${containerName}:${containerPath}/.`, hostPath], { quiet: true });
}

const SCHEMA_MAP_KEYS = new Set([
  '$defs',
  'definitions',
  'properties',
  'patternProperties',
  'dependentSchemas',
  'dependencies',
]);
const SCHEMA_CHILD_KEYS = new Set([
  'allOf',
  'anyOf',
  'oneOf',
  'prefixItems',
  'items',
  'contains',
  'additionalProperties',
  'unevaluatedProperties',
  'unevaluatedItems',
  'propertyNames',
  'not',
  'if',
  'then',
  'else',
  'contentSchema',
]);

function visitPythonSchemas(value, context) {
  if (Array.isArray(value)) return value.map((item) => visitPythonSchemas(item, context));
  if (value === null || typeof value !== 'object') return value;
  const result = Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      let childContext;
      if (context === 'schema-map') childContext = 'schema';
      else if (context === 'schema') {
        if (SCHEMA_MAP_KEYS.has(key)) childContext = 'schema-map';
        else if (SCHEMA_CHILD_KEYS.has(key)) childContext = 'schema';
      } else if (key === 'schemas') childContext = 'schema-map';
      else if (key === 'schema') childContext = 'schema';
      else if (key !== 'example' && key !== 'examples') childContext = 'document';
      return [key, childContext ? visitPythonSchemas(child, childContext) : structuredClone(child)];
    }),
  );
  return context === 'schema' ? annotatePythonSchemaNode(value, result) : result;
}

export function annotateClosedPythonSchemas(value) {
  const context = typeof value?.openapi === 'string' ? 'document' : 'schema';
  return visitPythonSchemas(value, context);
}

function annotatePythonSchemaNode(value, result) {
  // Generator 7.16 loses closed-object metadata for some OpenAPI 3.1 schemas.
  // Preserve the existing constraint as a vendor annotation for our template.
  if (value.additionalProperties === false) result['x-agentdb-closed-object'] = true;
  // Composed OpenAPI 3.1 responses can lose isAdditionalPropertiesTrue too.
  // Preserve both free and schema-valued maps. JSON Schema also permits extra
  // fields by default when an object omits additionalProperties entirely.
  const isObject =
    value.type === 'object' ||
    (Array.isArray(value.type) && value.type.includes('object')) ||
    value.properties !== undefined;
  const hasSchema =
    value.additionalProperties !== null && typeof value.additionalProperties === 'object';
  if (
    value.additionalProperties === true ||
    hasSchema ||
    (isObject && value.additionalProperties === undefined)
  ) {
    result['x-agentdb-open-object'] = true;
  }
  if (Array.isArray(value.type) && value.type.includes('null')) {
    // Generator 7.16 drops OpenAPI 3.1 nullable type-array constraints.
    const kinds = value.type.filter((kind) => kind !== 'null');
    if (kinds.length === 1) {
      result.type = kinds[0];
      result.nullable = true;
      result['x-agentdb-nullable'] = true;
    }
  }
  if (value.type === 'boolean' && value.enum?.length) {
    result['x-agentdb-boolean-enum'] = value.enum
      .map((entry) => (entry ? 'True' : 'False'))
      .join(', ');
  }
  return result;
}

export function normalizeNullablePythonAssignments(source) {
  // x-py-typing contains both the annotation and the aliased Field assignment.
  // The template's required nullable wrapper must enclose only the annotation.
  return source.replace(/^(\s+\w+: Optional\[)(.+?) = (Field\(.+\))\]$/gm, '$1$2] = $3');
}

export function buildPythonShadowGenerationCommand(options = {}) {
  const pins = options.pins ?? SHADOW_CLIENTGEN_PINS;
  const inputOpenApi = options.inputOpenApi ?? SHADOW_CLIENTGEN_PATHS.inputOpenApi;
  const outputDir = assertShadowOutputPath(
    options.outputDir ?? SHADOW_CLIENTGEN_PATHS.pythonOutput,
  );
  const containerName = createDisposableDockerContainerName(pins.dockerPythonContainerPrefix);
  return {
    inputOpenApi,
    outputDir,
    containerName,
    image: `openapitools/openapi-generator-cli:v${pins.openapiGeneratorVersion}`,
    generatorYaml: buildPythonGeneratorYaml({ pins }),
    pins,
  };
}

export async function generatePythonShadowClient(options = {}) {
  const command = buildPythonShadowGenerationCommand(options);
  const { inputOpenApi, outputDir, containerName, image, generatorYaml, pins } = command;

  assertShadowInputOpenApi(inputOpenApi);
  if (!existsSync(inputOpenApi)) {
    throw new Error(`OpenAPI input not found: ${inputOpenApi}`);
  }
  if (!dockerAvailable()) {
    throw new Error('docker is required for shadow python generation');
  }

  return withShadowOutput(outputDir, async () =>
    withDisposableDirectory('agentdb-shadow-python-', async (stagingDir) => {
      const specPath = join(stagingDir, 'openapi.json');
      const configPath = join(stagingDir, 'openapi-generator.yaml');
      const templatesPath = join(stagingDir, 'templates');
      const generatedPath = join(stagingDir, 'generated');

      const spec = JSON.parse(readFileSync(inputOpenApi, 'utf8'));
      writeFileSync(specPath, `${JSON.stringify(annotateClosedPythonSchemas(spec))}\n`);
      writeFileSync(configPath, generatorYaml);
      cpSync(SHADOW_CLIENTGEN_PATHS.pythonTemplates, templatesPath, { recursive: true });

      const plan = buildDockerPythonGeneratePlan({
        containerName,
        image,
        stagingDir,
        // agentdb.* labels of the naming module, purpose clientgen.
        labels: stackLabels({
          owner: pins.dockerPythonContainerPrefix,
          purpose: 'clientgen',
          createdAt: new Date().toISOString(),
        }),
      });

      await withDockerContainer(containerName, async () => {
        const createArgs = [...plan.createArgs];
        createArgs.splice(1, 0, ...(options.dockerCreateOptions ?? []));
        runDocker(createArgs, { quiet: options.quiet });
        for (const copy of plan.copyIn) {
          copyIntoContainer(containerName, join(stagingDir, copy.host), copy.container);
        }
        runDocker(['start', '-a', containerName], { quiet: options.quiet });
        copyOutOfContainer(
          containerName,
          plan.copyOut.container,
          join(stagingDir, plan.copyOut.host),
        );
      });

      normalizeLfTree(generatedPath);
      const modelsPath = join(generatedPath, pins.pythonImportPackage, 'models');
      for (const name of readdirSync(modelsPath)) {
        if (!name.endsWith('.py')) continue;
        const path = join(modelsPath, name);
        writeFileSync(
          path,
          `${normalizeNullablePythonAssignments(readFileSync(path, 'utf8')).trimEnd()}\n`,
        );
      }
      writePythonShadowMarker(generatedPath, pins);
      mkdirSync(dirname(outputDir), { recursive: true });
      cpSync(generatedPath, outputDir, { recursive: true });
      return { outputDir, containerName, pins };
    }),
  );
}

export function pythonShadowClientGenerated(outputDir) {
  const resolved = assertShadowOutputPath(outputDir);
  return (
    existsSync(join(resolved, SHADOW_CLIENTGEN_PINS.pythonImportPackage, 'api')) &&
    hasShadowClientMarker(resolved)
  );
}

export function listPythonShadowApiFiles(outputDir) {
  const apiDir = join(
    assertShadowOutputPath(outputDir),
    SHADOW_CLIENTGEN_PINS.pythonImportPackage,
    'api',
  );
  if (!existsSync(apiDir)) return [];
  const files = [];
  for (const name of readdirSync(apiDir)) {
    const full = join(apiDir, name);
    if (statSync(full).isFile() && name.endsWith('.py')) files.push(full);
  }
  return files.sort();
}
