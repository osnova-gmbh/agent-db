import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  REQUIRED_CI_STEPS,
  REQUIRED_MANIFEST_GATES,
  REQUIRED_SCRIPTS,
  scanAntisuppression,
} from '../../scripts/check-antisuppression.mjs';
import { loadGateManifest } from '../../scripts/verify-gates.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = new Set<string>();

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

async function tempTree() {
  const dir = await mkdtemp(join(tmpdir(), 'antisuppression-'));
  fixtures.add(dir);
  await mkdir(join(dir, 'docs', 'db'), { recursive: true });
  await writeFile(
    join(dir, 'docs', 'db', 'antisuppression-allowlist.json'),
    `${JSON.stringify({ version: 1, entries: [] }, null, 2)}\n`,
  );
  return dir;
}

function runScanner() {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(repoRoot, 'scripts', 'check-antisuppression.mjs')],
      {
        cwd: repoRoot,
        shell: false,
        windowsHide: true,
      },
    );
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
  });
}

describe('anti-suppression scanner', () => {
  it('is registered in the shared manifest and required policy lists', () => {
    const ids = loadGateManifest().gates.map((gate) => gate.id);
    expect(ids).toContain('check:antisuppression');
    expect(REQUIRED_SCRIPTS).toContain('check:antisuppression');
    expect(REQUIRED_CI_STEPS).toContain('pnpm check:antisuppression');
    expect(REQUIRED_MANIFEST_GATES).toContain('check:antisuppression');
  });

  it('passes the committed workspace via the public command', async () => {
    const result = await runScanner();
    expect(result.stderr).toBe('');
    expect(result.stdout).toMatch(/antisuppression ok/);
    expect(result.code).toBe(0);
  });

  it('detects skip, only, todo, empty catch, early return, and tautology fixtures', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'tests'), { recursive: true });
    await writeFile(
      join(root, 'tests', 'bad.test.ts'),
      `
import { describe, expect, it } from 'vitest';
describe.skip('hidden', () => {
  it.only('focused', () => {
    expect(true).toBe(true);
  });
  it.todo('later');
  it('swallows', () => {
    try {
      throw new Error('x');
    } catch {
    }
  });
  it('bails', () => {
    return;
    expect(1).toBe(1);
  });
  it.skipIf(process.env.CI, 'conditional', () => {});
});
`,
    );
    const hits = scanAntisuppression({
      root,
      skipPolicy: true,
      allowlist: { version: 1, entries: [] },
    });
    const rules = new Set(hits.map((hit) => hit.rule));
    expect(rules.has('skip')).toBe(true);
    expect(rules.has('only')).toBe(true);
    expect(rules.has('todo')).toBe(true);
    expect(rules.has('swallow')).toBe(true);
    expect(rules.has('early-return')).toBe(true);
    expect(rules.has('tautology')).toBe(true);
  });

  it('detects disabled suites and x-style suppression aliases', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'tests'), { recursive: true });
    await writeFile(
      join(root, 'tests', 'disabled.test.ts'),
      `
import { describe, it } from 'vitest';
describe.only('focused suite', () => {
  it('runs', () => {});
});
describe.todo('planned suite', () => {});
describe.skipIf(process.env.CI, 'conditional suite', () => {});
describe.runIf(process.env.SLOW, 'slow suite', () => {});
xit('legacy xit', () => {});
xtest('legacy xtest', () => {});
xdescribe('legacy xdescribe', () => {});
`,
    );
    const hits = await scanAntisuppression({
      root,
      skipPolicy: true,
      allowlist: { version: 1, entries: [] },
    });
    const rules = new Set(hits.map((hit) => hit.rule));
    expect(rules.has('only')).toBe(true);
    expect(rules.has('skip')).toBe(true);
    expect(rules.has('todo')).toBe(true);
    expect(hits.filter((hit) => hit.rule === 'skip')).toHaveLength(5);
  });

  it('allows finally cleanup and negative assertions', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'tests'), { recursive: true });
    await writeFile(
      join(root, 'tests', 'good.test.ts'),
      `
import { afterEach, describe, expect, it } from 'vitest';
describe('ok', () => {
  afterEach(() => {
    try {
      // restore fixture
    } finally {
      expect(['kept']).not.toHaveLength(0);
    }
  });
  it('asserts a real value', () => {
    const names = ['agentdb_api'];
    expect(names).toHaveLength(1);
    expect(true).not.toBe(false);
  });
});
`,
    );
    const hits = scanAntisuppression({
      root,
      skipPolicy: true,
      allowlist: { version: 1, entries: [] },
    });
    expect(hits).toEqual([]);
  });

  it('does not flag suppression words in normative prose under docs/', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'docs', 'normative'), { recursive: true });
    await writeFile(
      join(root, 'docs', 'normative', 'runbook.md'),
      [
        '# Slice A runbook',
        '',
        'A maintainer may call `it.skip` or `describe.only` to park a flaky test.',
        'The gate rejects `expect(true).toBe(true)` tautologies and empty `catch`',
        'blocks that swallow failures. Do not weaken the lint or coverage policy.',
        '',
        '```ts',
        'it.skip("parked", () => {});',
        '```',
        '',
      ].join('\n'),
    );
    const hits = scanAntisuppression({
      root,
      skipPolicy: true,
      allowlist: { version: 1, entries: [] },
    });
    expect(hits).toEqual([]);
  });

  it('honors an explicit bounded allowlist entry', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'tests'), { recursive: true });
    await writeFile(join(root, 'tests', 'legacy.test.ts'), "it.skip('parked', () => {});\n");
    const hits = scanAntisuppression({
      root,
      skipPolicy: true,
      allowlist: {
        version: 1,
        entries: [
          {
            path: 'tests/legacy.test.ts',
            rule: 'skip',
            reviewBy: '2026-12-31',
            justification: 'temporary parked fixture for scanner self-test',
          },
        ],
      },
    });
    expect(hits).toEqual([]);
  });

  it('detects removal of a required CI or manifest gate', async () => {
    const root = await tempTree();
    await mkdir(join(root, '.github', 'workflows'), { recursive: true });
    await mkdir(join(root, 'scripts'), { recursive: true });
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ scripts: { lint: 'eslint .', test: 'vitest' } }),
    );
    await writeFile(
      join(root, '.github', 'workflows', 'ci.yml'),
      'jobs:\n  check:\n    steps: []\n',
    );
    await writeFile(join(root, 'scripts', 'gate-manifest.json'), JSON.stringify({ gates: [] }));
    await writeFile(
      join(root, 'eslint.config.mjs'),
      "export default [{ ignores: ['tests/**'] }];\n",
    );
    const hits = scanAntisuppression({ root, allowlist: { version: 1, entries: [] } });
    const rules = new Set(hits.map((hit) => hit.rule));
    expect(rules.has('policy-script')).toBe(true);
    expect(rules.has('policy-ci')).toBe(true);
    expect(rules.has('policy-gate')).toBe(true);
    expect(rules.has('policy-ignore')).toBe(true);
  });
});
