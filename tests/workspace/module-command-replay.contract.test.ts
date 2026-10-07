import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { ERROR_CODES } from '../../packages/contracts/src/index.ts';
import { MODULE_SCHEMAS } from '../../packages/contracts/src/schema/module-schemas.ts';

it('documents exact-contract replay through the existing typed transport error vocabulary', async () => {
  expect(ERROR_CODES).toContain('version_conflict');
  expect(ERROR_CODES).toContain('idempotency_conflict');
  expect(MODULE_SCHEMAS['ModuleResult']!.description).toContain('exact stored module version');
  const openapi = JSON.parse(
    await readFile(new URL('../../docs/openapi.json', import.meta.url), 'utf8'),
  ) as {
    components: { schemas: Record<string, { enum?: string[]; description?: string }> };
  };
  expect(openapi.components.schemas['ModuleResult']!.description).toBe(
    MODULE_SCHEMAS['ModuleResult']!.description,
  );
  const client = await readFile(
    new URL(
      '../../clients/python-canonical/agentdb_client/models/agent_db_error.py',
      import.meta.url,
    ),
    'utf8',
  );
  expect(client).toContain("'version_conflict'");
  expect(client).toContain("'idempotency_conflict'");
});
