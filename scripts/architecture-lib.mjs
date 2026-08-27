import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';

export const SERVICE_PATHS = { api: 'services/api', coordinator: 'services/coordinator' };
export const packagePath = (logical) => SERVICE_PATHS[logical] ?? `packages/${logical}`;
export const edgeKey = ([source, target]) => `${source}->${target}`;

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function loadArchitecture(root, graphPath = 'tests/architecture/package-graph.json') {
  const graph = await readJson(resolve(root, graphPath));
  const manifests = new Map();
  for (const logical of Object.keys(graph.packages)) {
    const directory = packagePath(logical);
    manifests.set(logical, {
      directory,
      manifest: await readJson(join(root, directory, 'package.json')),
    });
  }
  return { graph, manifests };
}

export function importSpecifiers(text) {
  const result = [];
  const pattern =
    /(?:import|export)\s+(?:type\s+)?(?:[^'";]+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of text.matchAll(pattern)) result.push(match[1] ?? match[2] ?? match[3]);
  return result;
}

export async function sourceFiles(root, directories) {
  const result = [];
  async function walk(path) {
    const info = await stat(path).catch(() => null);
    if (!info) return;
    if (info.isFile()) {
      if (['.ts', '.tsx', '.js', '.mjs', '.cjs', '.sql'].includes(extname(path))) result.push(path);
      return;
    }
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (['dist', 'node_modules'].includes(entry.name)) continue;
      await walk(join(path, entry.name));
    }
  }
  for (const directory of directories) await walk(join(root, directory));
  return result;
}

export const posixRelative = (root, path) => relative(root, path).split(sep).join('/');
export const ownerForFile = (root, path, manifests) => {
  const rel = posixRelative(root, path);
  return [...manifests].find(([, value]) => rel.startsWith(`${value.directory}/`))?.[0];
};

export function resolveRelativeImport(importer, specifier) {
  return resolve(dirname(importer), specifier);
}
