import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const boundaries = [
  'contracts',
  'application',
  'database',
  'api',
  'coordinator',
  'queue-pgboss',
  'artifact-store',
  'sdk',
  'runtime-adapters',
  'module-kit',
  'observability',
  'deployment',
  'test-support',
] as const;
const pathFor = (name: string): string =>
  name === 'api' || name === 'coordinator' ? `services/${name}` : `packages/${name}`;

describe('workspace layout', () => {
  it('contains every A-001 buildable boundary', () => {
    for (const boundary of boundaries) {
      const directory = pathFor(boundary);
      expect(existsSync(join(root, directory, 'package.json')), boundary).toBe(true);
      expect(existsSync(join(root, directory, 'tsconfig.json')), boundary).toBe(true);
      expect(
        existsSync(join(root, directory, 'src/index.ts')) ||
          existsSync(join(root, directory, 'src/main.ts')),
        boundary,
      ).toBe(true);
      const manifest = JSON.parse(readFileSync(join(root, directory, 'package.json'), 'utf8')) as {
        name: string;
      };
      expect(manifest.name).toBe(`@agentdb/${boundary}`);
    }
  });
});
