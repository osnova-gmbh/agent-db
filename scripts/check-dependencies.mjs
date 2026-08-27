import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  edgeKey,
  importSpecifiers,
  loadArchitecture,
  ownerForFile,
  posixRelative,
  resolveRelativeImport,
  sourceFiles,
} from './architecture-lib.mjs';

export async function validateDependencies(root, graphPath) {
  const { graph, manifests } = await loadArchitecture(root, graphPath);
  const diagnostics = [];
  const allowed = new Set(graph.allowedEdges.map(edgeKey));
  const forbidden = new Set(graph.forbiddenEdges.map(edgeKey));
  const byName = new Map(Object.entries(graph.packages).map(([logical, name]) => [name, logical]));
  const edges = [];
  for (const [source, { manifest }] of manifests) {
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      const target = byName.get(dependency);
      if (target) edges.push([source, target]);
    }
  }
  for (const edge of edges) {
    const key = edgeKey(edge);
    if (!allowed.has(key)) {
      const rule = forbidden.has(key) ? 'dependency/forbidden-edge' : 'dependency/not-allowed';
      diagnostics.push(`${rule} ${edge[0]} -> ${edge[1]}`);
    }
    if (edge[0] !== 'test-support' && graph.productionForbiddenDependencies.includes(edge[1]))
      diagnostics.push(`dependency/production-isolation ${edge[0]} -> ${edge[1]}`);
  }
  for (const edge of graph.requiredEdges) {
    if (!edges.some((candidate) => edgeKey(candidate) === edgeKey(edge)))
      diagnostics.push(`dependency/required-edge ${edge[0]} -> ${edge[1]}`);
  }

  const adjacency = new Map(Object.keys(graph.packages).map((node) => [node, []]));
  edges.forEach(([source, target]) => adjacency.get(source).push(target));
  const visiting = [];
  const visited = new Set();
  function visit(node) {
    const at = visiting.indexOf(node);
    if (at >= 0) {
      diagnostics.push(`dependency/acyclic ${[...visiting.slice(at), node].join(' -> ')}`);
      return;
    }
    if (visited.has(node)) return;
    visiting.push(node);
    adjacency.get(node).forEach(visit);
    visiting.pop();
    visited.add(node);
  }
  Object.keys(graph.packages).forEach(visit);

  for (const file of await sourceFiles(
    root,
    [...manifests.values()].map(({ directory }) => `${directory}/src`),
  )) {
    const source = ownerForFile(root, file, manifests);
    for (const specifier of importSpecifiers(await readFile(file, 'utf8'))) {
      const targetName = [...byName.keys()].find(
        (name) => specifier === name || specifier.startsWith(`${name}/`),
      );
      const relativeTarget = specifier.startsWith('.')
        ? ownerForFile(root, resolveRelativeImport(file, specifier), manifests)
        : undefined;
      const target = targetName ? byName.get(targetName) : relativeTarget;
      if (!target || target === source) continue;
      const deep = targetName
        ? specifier !== targetName &&
          !manifests.get(target).manifest.exports?.[`.${specifier.slice(targetName.length)}`]
        : true;
      if (deep)
        diagnostics.push(
          `dependency/package-internal ${source} -> ${target}: ${specifier} in ${posixRelative(root, file)}`,
        );
      if (source !== target && !allowed.has(edgeKey([source, target]))) {
        let rule = 'dependency/import-direction';
        if (source === 'application') rule = 'dependency/application-concrete-adapter';
        else if (source === 'sdk' && ['api', 'coordinator'].includes(target))
          rule = 'dependency/sdk-server';
        else if (['api', 'coordinator'].includes(source) && ['api', 'coordinator'].includes(target))
          rule = 'dependency/process-separation';
        else if (target === 'test-support' && source !== 'test-support')
          rule = 'dependency/production-isolation';
        diagnostics.push(`${rule} ${source} -> ${target}: ${specifier}`);
      }
    }
  }
  return [...new Set(diagnostics)];
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(
    process.cwd(),
    process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : '.',
  );
  const graphPath = process.argv.includes('--graph')
    ? process.argv[process.argv.indexOf('--graph') + 1]
    : undefined;
  const diagnostics = await validateDependencies(root, graphPath);
  if (diagnostics.length) {
    diagnostics.forEach((message) => console.error(message));
    process.exitCode = 1;
  } else
    console.log(
      'dependencies ok: allowed graph, required edges, isolation, imports, and acyclicity',
    );
}
