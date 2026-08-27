import { access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  importSpecifiers,
  loadArchitecture,
  ownerForFile,
  posixRelative,
  sourceFiles,
} from './architecture-lib.mjs';

export async function validateExports(root, graphPath) {
  const { graph, manifests } = await loadArchitecture(root, graphPath);
  const diagnostics = [];
  for (const [logical, { directory, manifest }] of manifests) {
    for (const [entry, conditions] of Object.entries(manifest.exports ?? {})) {
      if (entry.includes('*') || entry.includes('internal')) {
        diagnostics.push(`exports/public-entry ${logical}: forbidden export ${entry}`);
        continue;
      }
      for (const [condition, target] of Object.entries(conditions)) {
        if (typeof target !== 'string' || !target.startsWith('./dist/') || target.includes('*')) {
          diagnostics.push(
            `exports/public-file ${logical}: ${entry}.${condition} is not a public built file`,
          );
          continue;
        }
        await access(join(root, directory, target)).catch(() =>
          diagnostics.push(`exports/public-file ${logical}: missing ${target}`),
        );
      }
    }
  }

  const byName = new Map(Object.entries(graph.packages).map(([logical, name]) => [name, logical]));
  for (const file of await sourceFiles(
    root,
    [...manifests.values()].map(({ directory }) => directory),
  )) {
    const owner = ownerForFile(root, file, manifests);
    const text = await import('node:fs/promises').then(({ readFile }) => readFile(file, 'utf8'));
    for (const specifier of importSpecifiers(text)) {
      const targetName = [...byName.keys()].find(
        (name) => specifier === name || specifier.startsWith(`${name}/`),
      );
      if (!targetName) continue;
      const target = byName.get(targetName);
      const subpath = specifier.slice(targetName.length);
      const declared = subpath === '' ? '.' : `.${subpath}`;
      if (!manifests.get(target).manifest.exports?.[declared]) {
        diagnostics.push(
          `exports/undeclared-deep-import ${owner}: ${specifier} targets ${target} from ${posixRelative(root, file)}`,
        );
      }
    }
  }
  return diagnostics;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(
    process.cwd(),
    process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : '.',
  );
  const graphPath = process.argv.includes('--graph')
    ? process.argv[process.argv.indexOf('--graph') + 1]
    : undefined;
  const diagnostics = await validateExports(root, graphPath);
  if (diagnostics.length) {
    diagnostics.forEach((message) => console.error(message));
    process.exitCode = 1;
  } else
    console.log('exports ok: declared entry points resolve to public built files; no deep imports');
}
