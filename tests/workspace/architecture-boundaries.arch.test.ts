import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const graph = JSON.parse(
  readFileSync(join(root, 'tests/architecture/package-graph.json'), 'utf8'),
) as {
  packages: Record<string, string>;
  allowedEdges: [string, string][];
  requiredEdges: [string, string][];
  forbiddenEdges: [string, string][];
  productionForbiddenDependencies: string[];
};
const servicePaths: Record<string, string> = {
  api: 'services/api',
  coordinator: 'services/coordinator',
};
const packagePath = (logical: string): string => servicePaths[logical] ?? `packages/${logical}`;
const edgeKey = (edge: readonly string[]): string => edge.join('->');

describe('package architecture contract', () => {
  it('declares exactly thirteen uniquely named, explicitly exported boundaries', () => {
    expect(Object.keys(graph.packages)).toHaveLength(13);
    expect(new Set(Object.values(graph.packages)).size).toBe(13);
    for (const [logical, expectedName] of Object.entries(graph.packages)) {
      const manifest = JSON.parse(
        readFileSync(join(root, packagePath(logical), 'package.json'), 'utf8'),
      ) as { name: string; exports: Record<string, unknown>; files: string[] };
      expect(manifest.name).toBe(expectedName);
      expect(manifest.files).toEqual(['dist']);
      expect(
        Object.keys(manifest.exports).every(
          (key) => !key.includes('*') && !key.includes('internal'),
        ),
      ).toBe(true);
    }
  });

  it('loads every built public root and rejects internal export declarations', async () => {
    for (const [logical, packageName] of Object.entries(graph.packages)) {
      const directory = packagePath(logical);
      const manifest = JSON.parse(readFileSync(join(root, directory, 'package.json'), 'utf8')) as {
        exports: Record<string, { import: string }>;
      };
      const publicRoot = manifest.exports['.']?.import;
      expect(publicRoot).toMatch(/^\.\/dist\/(?:index|main)\.js$/);
      await expect(
        import(pathToFileURL(join(root, directory, publicRoot!)).href),
      ).resolves.toBeDefined();
      expect(manifest.exports[`${packageName}/internal/example`]).toBeUndefined();
    }
  });

  it('allows every declared workspace dependency and remains acyclic', () => {
    const allowed = new Set(graph.allowedEdges.map(edgeKey));
    const actual: [string, string][] = [];
    for (const [logical] of Object.entries(graph.packages)) {
      const manifest = JSON.parse(
        readFileSync(join(root, packagePath(logical), 'package.json'), 'utf8'),
      ) as { dependencies?: Record<string, string> };
      for (const dependency of Object.keys(manifest.dependencies ?? {})) {
        const target = Object.entries(graph.packages).find(([, name]) => name === dependency)?.[0];
        if (target) actual.push([logical, target]);
      }
    }
    expect(actual.every((edge) => allowed.has(edgeKey(edge)))).toBe(true);
    expect(
      graph.requiredEdges.every((edge) =>
        actual.some((candidate) => edgeKey(candidate) === edgeKey(edge)),
      ),
    ).toBe(true);
    expect(
      graph.forbiddenEdges.every(
        (edge) => !actual.some((candidate) => edgeKey(candidate) === edgeKey(edge)),
      ),
    ).toBe(true);
    for (const [logical, target] of actual) {
      if (logical !== 'test-support')
        expect(graph.productionForbiddenDependencies).not.toContain(target);
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (node: string): void => {
      if (visiting.has(node)) throw new Error(`dependency cycle at ${node}`);
      if (visited.has(node)) return;
      visiting.add(node);
      for (const [, target] of actual.filter(([source]) => source === node)) visit(target);
      visiting.delete(node);
      visited.add(node);
    };
    for (const node of Object.keys(graph.packages)) visit(node);
  });
});
