#!/usr/bin/env node
// Claude Code PreToolUse hook (see .claude/settings.json): blocks `git push` and
// `gh pr create` until scripts/pre-pr-check.mjs has recorded a pass for HEAD.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}
const command = String(input?.tool_input?.command ?? '');
if (!/\bgit\b[^\n;&|]*\bpush\b|\bgh\s+pr\s+(create|ready)\b/.test(command)) process.exit(0);
if (/\bpush\b[^\n;&|]*(--delete|\s:\S)/.test(command)) process.exit(0);

const gate = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pre-pr-check.mjs');
const r = spawnSync(process.execPath, [gate, '--verify'], {
  cwd: input.cwd || process.cwd(),
  encoding: 'utf8',
});
if (r.status === 0) process.exit(0);
process.stderr.write(
  `Blocked: agent-db requires the pre-PR gate before any push or PR.\n${r.stderr || r.stdout}` +
    'Run `pnpm pre-pr` (unit, contract, architecture and PostgreSQL 17 suites), commit, then retry.\n',
);
process.exit(2);
