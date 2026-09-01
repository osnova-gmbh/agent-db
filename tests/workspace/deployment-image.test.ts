import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('production deployment image', () => {
  it('uses Node 22, a production deploy, and the compiled agentdb entry point', async () => {
    const dockerfile = await readFile(`${root}/packages/deployment/Dockerfile`, 'utf8');
    expect(dockerfile).toMatch(/^FROM node:22-/m);
    expect(dockerfile).toContain('deploy --legacy --prod /opt/agentdb');
    expect(dockerfile).toContain('COPY packages ./packages');
    expect(dockerfile).toContain('COPY services ./services');
    expect(dockerfile).toContain('COPY migrations ./migrations');
    expect(dockerfile).toContain('COPY docs/release-manifest.json ./docs/release-manifest.json');
    expect(dockerfile).toContain('ENTRYPOINT ["/opt/agentdb/dist/bin.js"]');
    expect(dockerfile).not.toMatch(/tsx|ts-node/);
    const manifest = JSON.parse(
      await readFile(`${root}/packages/deployment/package.json`, 'utf8'),
    ) as { dependencies: Record<string, string> };
    expect(manifest.dependencies['@agentdb/api']).toBe('workspace:*');
    expect(manifest.dependencies['@agentdb/coordinator']).toBe('workspace:*');
  });
});
