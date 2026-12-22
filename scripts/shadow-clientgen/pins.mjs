/** Pinned toolchain versions for shadow standard client generation (WS6-T01). */
export const SHADOW_CLIENTGEN_PINS = {
  openapiGeneratorVersion: '7.16.0',
  swaggerTypescriptApiVersion: '13.2.15',
  pythonDistribution: 'agentdb-client',
  pythonImportPackage: 'agentdb_client',
  pythonPackageVersion: '0.2.0.dev0',
  typescriptPackage: '@agentdb/sdk',
  typescriptPackageVersion: '0.2.0-shadow.0',
  publisher: 'AgentDb',
  repositoryUrl: 'https://github.com/osnova-gmbh/agent-db',
  dockerPythonContainerPrefix: 'agentdb-clientgen-python',
  cogitSources: {
    pythonConfig: 'packages/agentdb-client-python/openapi-generator.yaml',
    pythonTemplates: 'packages/agentdb-client-python/templates',
    typescriptGenerator: 'scripts/generate-ts-client.mjs',
    typescriptRuntime: 'packages/agentdb-client-ts/src/runtime.ts',
  },
};
