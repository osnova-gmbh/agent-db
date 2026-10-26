import { spawn } from 'node:child_process';
/** Opt-in cross-language fixture: real HTTP, no live endpoint or transport mock. */
export async function runReviewPythonFixture(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const executable = process.env['AGENTDB_REVIEW_PYTHON'],
    script = process.env['AGENTDB_REVIEW_PYTHON_HARNESS'];
  if (!executable || !script) throw new Error('review Python fixture is not configured');
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [script], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });
    let output = '',
      bytes = 0;
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error('review Python fixture timed out'));
    }, 60000);
    child.stdout.on('data', (data: Buffer) => {
      bytes += data.length;
      if (bytes > 16384) {
        child.kill();
        reject(new Error('review Python fixture output limit'));
      } else output += data.toString();
    });
    child.stderr.resume();
    child.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error('review Python fixture failed: ' + output));
        return;
      }
      try {
        resolve(JSON.parse(output) as Record<string, unknown>);
      } catch {
        reject(new Error('review Python fixture malformed proof'));
      }
    });
    child.stdin.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.stdin.end(JSON.stringify(input));
  });
}
