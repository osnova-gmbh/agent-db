import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formatLifecycleEvent } from '../../packages/platform-runtime/src/lifecycle.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

type Fence = { lang: string; body: string };

export function extractFences(markdown: string): Fence[] {
  const fences: Fence[] = [];
  const re = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown))) {
    fences.push({ lang: match[1] || 'text', body: match[2].trimEnd() });
  }
  return fences;
}

function run(args: string[], timeoutMs = 30_000) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(args[0], args.slice(1), {
      cwd: repoRoot,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out: ${args.join(' ')}`));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

describe('literate first-run README', () => {
  it('covers every fenced command or marks it illustrative', async () => {
    const readme = await readFile(join(repoRoot, 'README.md'), 'utf8');
    const fences = extractFences(readme);
    expect(fences.some((fence) => fence.lang === 'illustrative')).toBe(true);
    const commands = fences
      .filter((fence) => fence.lang === 'text')
      .flatMap((fence) =>
        fence.body
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !line.startsWith('#')),
      );
    expect(commands).toEqual([
      'pnpm install --frozen-lockfile',
      'pnpm verify',
      'node scripts/compose.mjs up',
      'node scripts/compose.mjs query "select version(), current_database(), current_user"',
      'node scripts/compose.mjs reset',
    ]);
    const jsonFences = fences.filter((fence) => fence.lang === 'json');
    expect(jsonFences).toHaveLength(1);
    const lines = jsonFences[0].body.split(/\r?\n/).filter(Boolean);
    expect(JSON.parse(lines[0])).toEqual(
      JSON.parse(
        formatLifecycleEvent({
          event: 'startup',
          service: 'api',
          state: 'running',
          serving: false,
        }),
      ),
    );
    expect(JSON.parse(lines[1])).toEqual(
      JSON.parse(
        formatLifecycleEvent({
          event: 'shutdown',
          service: 'api',
          state: 'stopped',
          serving: false,
        }),
      ),
    );
    expect(readme).toMatch(/IPC control message `shutdown`/);
    expect(readme).toMatch(/Unsupported engine/);
    expect(readme).toMatch(
      /\[`docs\/agentdb-build-spec\.md`\]\(docs\/agentdb-build-spec\.md\) is the active/,
    );
    expect(readme).toMatch(/background and adjudicates product meaning only/);
    expect(readme).toMatch(/It does not add release scope/);
    expect(readme).not.toMatch(/sole semantic authority|This repository is assembling Slice A/);
    expect(readme).not.toMatch(/C:\\ai\\_experiments\\agent-db/);

    const authorityIndex = await readFile(join(repoRoot, 'docs', 'normative-index.md'), 'utf8');
    expect(authorityIndex).toMatch(/agentdb-build-spec\.md.*active implementation/s);
    expect(authorityIndex).toMatch(/Specification 1\.1.*background.*does not add/s);
    expect(authorityIndex).not.toMatch(/Sole semantic authority/);
  });

  it('executes the documented compose CLI usage without re-running verify', async () => {
    const compose = await run([process.execPath, join(repoRoot, 'scripts', 'compose.mjs')]);
    expect(compose.code).toBe(1);
    expect(compose.stderr).toMatch(/usage: node scripts\/compose\.mjs <config\|up\|query\|reset>/);
  });
});
