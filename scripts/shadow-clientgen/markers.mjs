import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHADOW_CLIENT_MARKER } from './output-guard.mjs';

export function writePythonShadowMarker(outputDir, pins) {
  writeFileSync(
    join(outputDir, SHADOW_CLIENT_MARKER),
    `${JSON.stringify(
      {
        publisher: pins.publisher,
        distribution: pins.pythonDistribution,
        importPackage: pins.pythonImportPackage,
        packageVersion: pins.pythonPackageVersion,
        generator: 'openapi-generator',
        generatorVersion: pins.openapiGeneratorVersion,
      },
      null,
      2,
    )}\n`,
  );

  const pkgInfo = join(outputDir, pins.pythonImportPackage, '__init__.py');
  if (!existsSync(pkgInfo)) return;
  const existing = readFileSync(pkgInfo, 'utf8');
  if (existing.includes('AGENTDB_SHADOW_CLIENT')) return;
  writeFileSync(
    pkgInfo,
    `# AgentDb shadow client (${pins.pythonDistribution} / ${pins.pythonImportPackage})\n${existing}`,
  );
}

export function writeTypeScriptShadowMarker(outputDir, pins) {
  writeFileSync(
    join(outputDir, SHADOW_CLIENT_MARKER),
    `${JSON.stringify(
      {
        publisher: pins.publisher,
        packageName: pins.typescriptPackage,
        packageVersion: pins.typescriptPackageVersion,
        generator: 'swagger-typescript-api',
        generatorVersion: pins.swaggerTypescriptApiVersion,
      },
      null,
      2,
    )}\n`,
  );
}

export function readShadowClientMarker(outputDir) {
  return JSON.parse(readFileSync(join(outputDir, SHADOW_CLIENT_MARKER), 'utf8'));
}
