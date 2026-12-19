import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXACT_ROLE_NAMES,
  assertExactRoleSet,
  findForbiddenAliases,
  loadAndAssertMatrix,
  parseRoleMatrix,
  scanTree,
} from '../../scripts/check-role-contract.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = new Set<string>();

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

async function tempTree() {
  const dir = await mkdtemp(join(tmpdir(), 'role-contract-'));
  fixtures.add(dir);
  return dir;
}

describe('role matrix parser', () => {
  it('accepts the committed exact eleven-role set', async () => {
    const names = await loadAndAssertMatrix(join(repoRoot, 'docs', 'db', 'role-matrix.json'));
    expect([...names].sort()).toEqual([...EXACT_ROLE_NAMES].sort());
  });

  it('rejects a matrix that drops or aliases a role', () => {
    const raw = JSON.stringify({
      roles: EXACT_ROLE_NAMES.filter((name) => name !== 'agentdb_health').map((name) => ({ name })),
    });
    const { names } = parseRoleMatrix(raw);
    expect(() => assertExactRoleSet(names)).toThrow(/role set mismatch/);
  });

  it('does not invent grants for agentdb_health', async () => {
    const matrix = JSON.parse(
      await readFile(join(repoRoot, 'docs', 'db', 'role-matrix.json'), 'utf8'),
    );
    const health = matrix.roles.find((role: { name: string }) => role.name === 'agentdb_health');
    expect(health.statedPrivileges).toEqual([]);
  });
});

describe('alias scanner fixtures', () => {
  it('flags agentdb_deploy and merged agentdb_queue in product SQL', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'packages', 'db-core'), { recursive: true });
    await writeFile(
      join(root, 'packages', 'db-core', 'roles.sql'),
      'CREATE ROLE agentdb_deploy;\nGRANT ALL TO agentdb_queue;\n',
    );
    const findings = await scanTree(root);
    expect(findings.map((f) => f.alias).sort()).toEqual(['agentdb_deploy', 'agentdb_queue']);
  });

  it('allows the four exact queue role names', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'services', 'api'), { recursive: true });
    await writeFile(
      join(root, 'services', 'api', 'pools.ts'),
      'const roles = ["agentdb_queue_owner","agentdb_queue_migrator","agentdb_queue_api","agentdb_queue_coordinator"];\n',
    );
    expect(await scanTree(root)).toEqual([]);
  });

  it('does not scan historical planning prose outside product roots', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'docs'), { recursive: true });
    await mkdir(join(root, 'packages'), { recursive: true });
    await writeFile(
      join(root, 'docs', 'planning-corrections.md'),
      'The planner invented agentdb_deploy and a merged agentdb_queue. Those aliases are forbidden.\n',
    );
    expect(await scanTree(root)).toEqual([]);
    expect(findForbiddenAliases('planner used agentdb_deploy')).toHaveLength(1);
  });
});
