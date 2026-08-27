import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packagePath, readJson } from './architecture-lib.mjs';
import { validateDependencies } from './check-dependencies.mjs';
import { validateExports } from './check-exports.mjs';
import { validateSourceBoundaries } from './check-source-boundaries.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export async function runArchitectureFixtures(root = repoRoot) {
  const fixtures = [
    'cycle',
    'application-concrete-adapter',
    'api-coordinator',
    'sdk-server',
    'production-test-support',
    'undeclared-deep-import',
    'wildcard-export',
    'missing-export',
    'protected-table-dml',
    'vendor-queue-type',
  ];
  const failures = [];
  for (const name of fixtures) {
    const fixture = await readJson(join(root, 'tests/architecture/fixtures', `${name}.json`));
    const temp = await mkdtemp(join(tmpdir(), 'agentdb-architecture-'));
    try {
      await cp(join(root, 'tests/architecture/package-graph.json'), join(temp, 'graph.json'));
      const graph = await readJson(join(temp, 'graph.json'));
      if (fixture.allowedEdges) graph.allowedEdges.push(...fixture.allowedEdges);
      await writeFile(join(temp, 'graph.json'), `${JSON.stringify(graph, null, 2)}\n`);
      for (const logical of Object.keys(graph.packages)) {
        const directory = packagePath(logical);
        await mkdir(join(temp, directory), { recursive: true });
        await cp(join(root, directory, 'package.json'), join(temp, directory, 'package.json'), {
          recursive: true,
        });
        await cp(join(root, directory, 'dist'), join(temp, directory, 'dist'), {
          recursive: true,
          force: true,
        }).catch(() => undefined);
      }
      for (const [logical, additions] of Object.entries(fixture.dependencies ?? {})) {
        const path = join(temp, packagePath(logical), 'package.json');
        const manifest = await readJson(path);
        manifest.dependencies = { ...manifest.dependencies, ...additions };
        await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
      }
      for (const [logical, additions] of Object.entries(fixture.exports ?? {})) {
        const path = join(temp, packagePath(logical), 'package.json');
        const manifest = await readJson(path);
        manifest.exports = { ...manifest.exports, ...additions };
        await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
      }
      if (fixture.source) {
        const path = join(temp, packagePath(fixture.source.owner), 'src/fixture.ts');
        await mkdir(join(temp, packagePath(fixture.source.owner), 'src'), { recursive: true });
        await writeFile(path, `${fixture.source.text}\n`);
      }
      const diagnostics =
        fixture.check === 'dependencies'
          ? await validateDependencies(temp, 'graph.json')
          : fixture.check === 'exports'
            ? await validateExports(temp, 'graph.json')
            : await validateSourceBoundaries(temp, ['packages', 'services']);
      if (!diagnostics.some((message) => message.includes(fixture.expected)))
        failures.push(`${name}: expected ${fixture.expected}; received ${diagnostics.join('; ')}`);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
  return failures;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const failures = await runArchitectureFixtures();
  if (failures.length) {
    failures.forEach((failure) => console.error(failure));
    process.exitCode = 1;
  } else
    console.log(
      'architecture fixtures ok: 10 forbidden categories rejected with expected diagnostics',
    );
}
