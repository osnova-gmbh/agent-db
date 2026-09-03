import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PRODUCT_ROOTS,
  findBoundaryViolations,
  findForbiddenSchemas,
  findQueryRoutes,
  findSecretLiterals,
  findSemanticQueueMethods,
  isSecretFilename,
  scanScope,
} from '../../scripts/check-scope.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = new Set<string>();

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

async function tempTree() {
  const dir = await mkdtemp(join(tmpdir(), 'static-gates-'));
  fixtures.add(dir);
  return dir;
}

function runEslint(stdin: string, filename: string) {
  const eslintBin = join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js');
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [eslintBin, '--stdin', '--stdin-filename', filename], {
      cwd: repoRoot,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(stdin);
  });
}

describe('scope scanner fixtures', () => {
  it('always scans product folders and does not treat docs as a product root', () => {
    expect(PRODUCT_ROOTS).toEqual(['packages', 'services']);
  });

  it('fails query routes, forbidden schemas, secrets, aliases, and queue semantics', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'packages', 'db-core', 'src'), { recursive: true });
    await mkdir(join(root, 'packages', 'queue-boundary', 'src'), { recursive: true });
    await mkdir(join(root, 'services', 'api', 'src'), { recursive: true });
    await writeFile(
      join(root, 'packages', 'db-core', 'src', 'bad.ts'),
      "export const route = '/query';\nexport const schema = 'cogit_saas';\nimport x from '@agentdb/api';\n",
    );
    await writeFile(
      join(root, 'packages', 'queue-boundary', 'src', 'work.ts'),
      'export async function dispatch() { return 1; }\n',
    );
    await writeFile(join(root, 'services', 'api', 'src', 'key.pem'), 'not-a-real-key\n');
    await writeFile(
      join(root, 'services', 'api', 'src', 'secrets.ts'),
      "export const token = 'sk-abcdefghijklmnopqrstuvwxyz012345';\n",
    );
    await writeFile(
      join(root, 'packages', 'db-core', 'src', 'roles.sql'),
      'CREATE ROLE agentdb_deploy;\n',
    );

    const findings = await scanScope(root);
    const kinds = new Set(findings.map((f) => f.kind));
    expect(kinds.has('query-route')).toBe(true);
    expect(kinds.has('forbidden-schema')).toBe(true);
    expect(kinds.has('package-to-service')).toBe(true);
    expect(kinds.has('semantic-queue-method')).toBe(true);
    expect(kinds.has('secret-file')).toBe(true);
    expect(kinds.has('secret-literal')).toBe(true);
    expect(kinds.has('forbidden-alias')).toBe(true);
  });

  it('does not scan historical docs prose', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'docs'), { recursive: true });
    await mkdir(join(root, 'packages'), { recursive: true });
    await writeFile(
      join(root, 'docs', 'history.md'),
      'retired /query and cogit_saas plus agentdb_deploy live only in this prose\n',
    );
    expect(await scanScope(root)).toEqual([]);
  });

  it('unit helpers catch each forbidden class', () => {
    expect(findQueryRoutes('const q = "select query from cases"')).toEqual([]);
    expect(findQueryRoutes("const path = '/query'")).toHaveLength(1);
    expect(findForbiddenSchemas('create schema cogit_rt_legacy')).toHaveLength(1);
    expect(findSecretLiterals('BEGIN RSA PRIVATE KEY')).toHaveLength(1);
    expect(
      findSemanticQueueMethods('export function send() {}', 'packages/queue-boundary/src/api.ts'),
    ).toHaveLength(1);
    expect(
      findBoundaryViolations(
        "import x from '../../other/src/index.js'",
        'packages/db-core/src/a.ts',
      ),
    ).toHaveLength(1);
    expect(isSecretFilename('services/api/credentials.json')).toBe(true);
  });
});

describe('eslint boundary fixtures', () => {
  it('rejects a package importing a service through the repo ESLint config', async () => {
    const result = await runEslint(
      "import { bootApiShell } from '@agentdb/api';\nexport const leak = bootApiShell;\n",
      'packages/db-core/src/eslint-boundary-fixture.ts',
    );
    expect(result.code).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/no-restricted-imports/);
  });
});
