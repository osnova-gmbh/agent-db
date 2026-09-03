import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GATES } from '../../scripts/validate-observability.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('observability and redaction acceptance', () => {
  it('exports required metrics and redacts structured logs', async () => {
    const child = await new Promise<{ code: number | null; lines: string[] }>((resolve, reject) => {
      const proc = spawn(process.execPath, ['scripts/validate-observability.mjs'], {
        cwd: repoRoot,
        shell: false,
        windowsHide: true,
      });
      let stdout = '';
      proc.stdout.on('data', (chunk) => (stdout += chunk.toString()));
      proc.stderr.on('data', (chunk) => (stdout += chunk.toString()));
      proc.on('error', reject);
      proc.on('close', (code) =>
        resolve({
          code,
          lines: stdout.split(/\r?\n/).filter(Boolean),
        }),
      );
    });
    const entries = child.lines.map(
      (line) => JSON.parse(line) as { gate?: string; status?: string },
    );
    for (const gate of GATES) {
      expect(entries.find((entry) => entry.gate === gate)?.status).toBe('PASS');
    }
    expect(child.code).toBe(0);
  });
});
