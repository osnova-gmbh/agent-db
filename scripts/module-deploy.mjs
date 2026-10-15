import {
  initializeApplication,
  planModule,
  applyModule,
  inspectModules,
} from '../packages/deployment/dist/index.js';

const safeCodes = new Set([
  'validation_failed',
  'not_found',
  'version_conflict',
  'idempotency_conflict',
  'permission_denied',
  'capability_not_installed',
  'policy_denied',
  'invalid_transition',
  'tenant_selection_required',
  'deployment_busy',
]);
let lockTimeoutMs = 5_000;
try {
  if (
    (process.argv.length !== 4 && process.argv.length !== 6) ||
    process.argv[2] !== '--operation' ||
    (process.argv.length === 6 && process.argv[4] !== '--lock-timeout-ms')
  )
    throw new Error('validation_failed');
  const operation = process.argv[3];
  if (!['initializeApplication', 'plan', 'apply', 'inspect'].includes(operation))
    throw new Error('validation_failed');
  lockTimeoutMs = process.argv.length === 6 ? Number(process.argv[5]) : 5_000;
  if (
    (process.argv.length === 6 && !/^[1-9][0-9]*$/.test(process.argv[5])) ||
    !Number.isSafeInteger(lockTimeoutMs) ||
    lockTimeoutMs > 60_000
  )
    throw new Error('validation_failed');
  const connectionString = process.env.AGENTDB_DEPLOYMENT_DATABASE_URL;
  if (!connectionString) throw new Error('authentication_required');
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.username !== 'agentdb_migrator')
    throw new Error('permission_denied');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 262144) throw new Error('validation_failed');
    chunks.push(chunk);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const approvals = JSON.parse(process.env.AGENTDB_DEPLOYMENT_APPROVED_ARTIFACTS ?? '[]');
  if (
    !Array.isArray(approvals) ||
    approvals.length > 128 ||
    approvals.some(
      (a) =>
        !a ||
        typeof a.moduleKey !== 'string' ||
        !/^[a-z][a-z0-9._-]{1,95}$/.test(a.moduleKey) ||
        typeof a.artifactSha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(a.artifactSha256) ||
        Object.keys(a).some((k) => !['moduleKey', 'artifactSha256', 'maintenance', 'retainPinnedWork'].includes(k)) ||
        (a.retainPinnedWork !== undefined && a.retainPinnedWork !== true),
    )
  )
    throw new Error('validation_failed');
  const config = { connectionString };
  const lockOptions = { timeoutMs: lockTimeoutMs };
  const result =
    operation === 'initializeApplication'
      ? await initializeApplication(config, input, lockOptions)
      : operation === 'plan'
        ? await planModule(config, input, approvals, lockOptions)
        : operation === 'apply'
          ? await applyModule(config, input, approvals, lockOptions)
          : await inspectModules(config, input, lockOptions);
  process.stdout.write(`${JSON.stringify(result)}\n`);
} catch (error) {
  const code = safeCodes.has(error?.message)
    ? error.message
    : error?.message === 'authentication_required'
      ? 'authentication_required'
      : 'installation_failed';
  process.stdout.write(
    `${JSON.stringify({ error: { code, message: code, retryable: code === 'version_conflict' || code === 'deployment_busy', ...(code === 'deployment_busy' ? { lockTimeoutMs } : {}) } })}\n`,
  );
  process.exitCode = 1;
}
