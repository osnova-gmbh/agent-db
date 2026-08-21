import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const REQUIRED_PACKAGES = [
  '@agentdb/db-core',
  '@agentdb/platform-runtime',
  '@agentdb/queue-boundary',
  '@agentdb/api',
  '@agentdb/coordinator',
] as const;

const REQUIRED_PATHS = [
  'package.json',
  'pnpm-workspace.yaml',
  'pnpm-lock.yaml',
  'tsconfig.base.json',
  'packages/db-core/src/index.ts',
  'packages/platform-runtime/src/index.ts',
  'packages/queue-boundary/src/index.ts',
  'services/api/src/main.ts',
  'services/coordinator/src/main.ts',
] as const;

describe('workspace layout', () => {
  it('keeps the exact Slice A package names', () => {
    const names = REQUIRED_PACKAGES.map((name) => {
      const rel =
        name === '@agentdb/api'
          ? 'services/api/package.json'
          : name === '@agentdb/coordinator'
            ? 'services/coordinator/package.json'
            : `packages/${name.slice('@agentdb/'.length)}/package.json`;
      const manifest = JSON.parse(readFileSync(join(repoRoot, rel), 'utf8')) as { name: string };
      return manifest.name;
    });
    expect(names).toEqual([...REQUIRED_PACKAGES]);
  });

  it('has the required root and package files', () => {
    for (const rel of REQUIRED_PATHS) {
      expect(existsSync(join(repoRoot, rel)), rel).toBe(true);
    }
  });

  it('does not introduce planner role aliases in package source', () => {
    const sources = [
      'packages/db-core/src/index.ts',
      'packages/platform-runtime/src/index.ts',
      'packages/queue-boundary/src/index.ts',
      'services/api/src/main.ts',
      'services/coordinator/src/main.ts',
    ].map((rel) => readFileSync(join(repoRoot, rel), 'utf8'));
    const joined = sources.join('\n');
    expect(joined).toMatch(/agentdb_owner/);
    expect(joined).toMatch(/agentdb_queue_api/);
    expect(joined).toMatch(/agentdb_queue_coordinator/);
    expect(joined).not.toMatch(/(?:^|[^_])agentdb_deploy(?:[^_]|$)/m);
  });
});
