import { SHADOW_CLIENTGEN_PINS } from './pins.mjs';

export function buildPythonGeneratorYaml({ pins = SHADOW_CLIENTGEN_PINS } = {}) {
  return `# AgentDb shadow Python client generator configuration (WS6-T01).
# Vendored from Sprint 014 OpenAPI Generator settings (read-only port).
generatorName: python
inputSpec: /tmp/openapi.json
outputDir: /tmp/out
additionalProperties:
  packageName: ${pins.pythonImportPackage}
  projectName: ${pins.pythonDistribution}
  packageVersion: ${pins.pythonPackageVersion}
  packageUrl: ${pins.repositoryUrl}
  gitUserId: osnova-gmbh
  gitRepoId: agent-db
  library: urllib3
  hideGenerationTimestamp: "true"
  useOneOfDiscriminatorLookup: "true"
  generateSourceCodeOnly: "false"
  lazyImports: "false"
  setEnsureAsciiToFalse: "true"
  mapNumberTo: float
globalProperties:
  apiTests: "false"
  modelTests: "false"
  apiDocs: "false"
  modelDocs: "false"
`;
}

export function buildDockerPythonGeneratePlan({
  containerName,
  image,
  stagingDir,
  specFileName = 'openapi.json',
  configFileName = 'openapi-generator.yaml',
  labels = {},
}) {
  return {
    containerName,
    image,
    stagingDir,
    createArgs: [
      'create',
      '--name',
      containerName,
      '--network=none',
      '--pull=never',
      '--cpus=1',
      '--memory=1g',
      '--memory-swap=1g',
      ...Object.entries(labels).flatMap(([key, value]) => ['--label', `${key}=${value}`]),
      image,
      'generate',
      '-g',
      'python',
      '-i',
      `/tmp/${specFileName}`,
      '-o',
      '/tmp/out',
      '-c',
      `/tmp/${configFileName}`,
      '-t',
      '/tmp/templates',
      '--skip-validate-spec',
    ],
    copyIn: [
      { host: specFileName, container: `/tmp/${specFileName}` },
      { host: configFileName, container: `/tmp/${configFileName}` },
      { host: 'templates', container: '/tmp/templates' },
    ],
    copyOut: { container: '/tmp/out/.', host: 'generated' },
  };
}
