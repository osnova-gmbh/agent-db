import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  composeApi,
  composeCoordinator,
  composeMigrator,
  composeVerifier,
} from '@agentdb/deployment';

const root = fileURLToPath(new URL('../..', import.meta.url));

async function readSource(relativePath: string): Promise<string> {
  return readFile(join(root, relativePath), 'utf8');
}

describe('Sprint 014 release gaps', () => {
  it.fails('packaged api process wires product HTTP routes instead of probes only', async () => {
    const main = await readSource('services/api/src/main.ts');
    const bin = await readSource('services/api/src/bin.ts');
    expect(main).toMatch(/bootApiShell[\s\S]*createAdminHttpServer|createApi\(/);
    expect(bin).toMatch(/createApi|createAdminHttpServer/);
  });

  it.fails('packaged coordinator process runs scheduler work instead of probes only', async () => {
    const main = await readSource('services/coordinator/src/main.ts');
    const bin = await readSource('services/coordinator/src/bin.ts');
    expect(main).toMatch(/bootCoordinatorShell[\s\S]*createCoordinator\(/);
    expect(bin).toMatch(/createCoordinator/);
  });

  it.fails('deployment composition roots are production-configured', () => {
    expect(composeApi().state).toBe('configured');
    expect(composeCoordinator().state).toBe('configured');
    expect(composeMigrator().state).toBe('configured');
    expect(composeVerifier().state).toBe('configured');
  });

  it.fails(
    'http edge validates OIDC JWTs instead of trusting x-agentdb identity headers',
    async () => {
      const source = await readSource('services/api/src/http.ts');
      expect(source).toMatch(/RequestAuthenticationPort|authenticateRequest|verifyBearer/);
      expect(source).not.toMatch(/header\(request, 'x-agentdb-issuer'\)/);
    },
  );

  it.fails(
    'artifact adapter defaults to configured object storage instead of os tmpdir',
    async () => {
      const source = await readSource('packages/artifact-store/src/index.ts');
      expect(source).not.toMatch(/\btmpdir\b/);
      expect(source).toMatch(/objectStore|S3|configured/i);
    },
  );

  it.fails('backup gate restores dump into isolated empty installation', async () => {
    const source = await readSource('tests/workspace/m5-recovery-freeze.test.ts');
    expect(source).toMatch(/pg_restore|restoreDump|restoreIntoEmpty/i);
  });
});
