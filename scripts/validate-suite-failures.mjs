import { spawn } from 'node:child_process';

const suites = ['unit', 'contract', 'architecture', 'database-integration', 'end-to-end'];
const pnpmCli = process.env.npm_execpath;

if (!pnpmCli) throw new Error('pnpm CLI path is unavailable');

function run(suite) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [pnpmCli, `test:${suite}`], {
      env: { ...process.env, AGENTDB_FAIL_SUITE: suite },
      stdio: 'pipe',
      shell: false,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) reject(new Error(`${suite} accepted its deliberate failure`));
      else if (signal) reject(new Error(`${suite} was terminated by ${signal}:\n${output}`));
      else resolve();
    });
  });
}

for (const suite of suites) {
  await run(suite);
  process.stdout.write(`${suite}: deliberate failure returned nonzero\n`);
}
