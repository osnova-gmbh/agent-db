#!/usr/bin/env node
// Claude's early warning for explicit main pushes. Git's pre-push hook receives
// resolved destinations, including implicit pushes, aliases and mixed refspecs.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}
const cwd = input.cwd || process.cwd();
const commands = String(input.tool_input?.command ?? '').split(/[\n;&|]+/);
for (const raw of commands) {
  const cmd = raw.replace(/['"]/g, '');
  if (/\bgh\s+pr\s+create\b/.test(cmd)) {
    const base = /(?:^|\s)(?:--base|-B)[=\s]+(\S+)/.exec(cmd)?.[1] ?? 'main';
    if (base !== 'main') continue;
    const head =
      /(?:^|\s)(?:--head|-H)[=\s]+(\S+)/.exec(cmd)?.[1] ??
      spawnSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf8' }).stdout?.trim();
    if (head !== 'staging') {
      process.stderr.write(
        'Use gh pr create --base staging. Promote staging to main as a batch.\n',
      );
      process.exit(2);
    }
    continue;
  }
  const push = /\bgit\b.*?\bpush\b(.*)/.exec(cmd)?.[1];
  if (!push || !/(?:^|\s)\+?(?:[^\s:]+:)?(?:refs\/heads\/)?main(?:\s|$)/.test(push)) continue;
  const gate = fileURLToPath(new URL('../pre-pr-check.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [gate, '--verify', '--postgres'], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    process.stderr.write('Direct pushes to main require pnpm pre-pr --postgres.\n');
    process.exit(2);
  }
}
