/** Disposable loopback AgentDb for trials with real workers and model providers. */
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isIPv4 } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dockerBin, preflightDocker, runCommand } from './compose.mjs';
import { composeDir, standaloneFile, ensureEnv, readEnvFile } from './hndb.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const stateRoot = join(root, '.local-e2e');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const secret = () => randomBytes(32).toString('hex');
const slug = /^[a-z][a-z0-9-]{0,31}$/;
const hex = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const usage =
  'node scripts/local-e2e.mjs start <name> [--subnet PRIVATE_CIDR]\n' +
  'node scripts/local-e2e.mjs <restart|reset> <name>\n' +
  'node scripts/local-e2e.mjs publish <name> <prepared.json> <model.json>\n' +
  'node scripts/local-e2e.mjs exec <name> [--receipt PATH | --module-operator] -- PROGRAM [ARGS]';

function plain(path, directory = false) {
  const info = lstatSync(path);
  if (directory ? !info.isDirectory() : !info.isFile())
    throw new Error('Expected an ordinary local file or directory.');
  return path;
}

function json(path) {
  if (lstatSync(plain(path)).size > 1024 * 1024) throw new Error('JSON input exceeds 1 MiB.');
  return JSON.parse(readFileSync(path, 'utf8'));
}

function replaceFile(path, text) {
  if (existsSync(path)) plain(path);
  const temporary = path + '.' + randomUUID() + '.tmp';
  writeFileSync(temporary, text, { flag: 'wx', mode: 0o600 });
  try {
    renameSync(temporary, path);
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
}

function save(path, value) {
  replaceFile(path, JSON.stringify(value, null, 2) + '\n');
}

function composeEnv() {
  // Use only the session's saved settings for Compose interpolation.
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(COMPOSE_|AGENTDB_|POSTGRES_|DOCKER_HOST$|DOCKER_CONTEXT$)/i.test(key),
    ),
  );
}

function ownedSession(name) {
  const directory = join(plain(stateRoot, true), name);
  plain(directory, true);
  const stamp = json(join(directory, 'session.json'));
  const path = plain(join(directory, '.env'));
  const env = readEnvFile(path);
  if (
    stamp.name !== name ||
    !/^agentdb-e2e-[a-f0-9]{24}$/.test(stamp.project) ||
    env.COMPOSE_PROJECT_NAME !== stamp.project ||
    env.AGENTDB_COMPOSE_OWNER !== stamp.project ||
    env.POSTGRES_DB !== 'agentdb' ||
    env.AGENTDB_DEPLOYMENT_MODE !== 'test' ||
    env.AGENTDB_PG_VOLUME !== stamp.project + '-pg' ||
    env.AGENTDB_ARTIFACT_VOLUME !== stamp.project + '-artifacts' ||
    env.AGENTDB_PG_NETWORK !== stamp.project + '-network'
  )
    throw new Error('Disposable AgentDb session identity does not match.');
  const networkFile = stamp.subnet ? plain(join(directory, 'network.yaml')) : null;
  return { directory, stamp, env, path, networkFile };
}

async function compose(session, args, options = {}) {
  const env = composeEnv();
  try {
    return await runCommand(
      dockerBin(env),
      [
        'compose',
        '-p',
        session.stamp.project,
        '--env-file',
        session.path,
        '-f',
        standaloneFile,
        ...(session.networkFile ? ['-f', session.networkFile] : []),
        ...args,
      ],
      { cwd: composeDir, env, timeoutMs: 600_000, ...options },
    );
  } catch (error) {
    process.stderr.write(
      `Compose operation ${args[0]} failed. Inspect the session's Docker logs.\n`,
    );
    // Docker errors can quote expanded connection or HTTP parameters.
    if (process.env.AGENTDB_LOCAL_E2E_DEBUG === '1') {
      const redacted = Object.values(session.env)
        .filter((value) => typeof value === 'string' && value.length >= 16)
        .reduce((message, value) => message.replaceAll(value, '<redacted>'), String(error))
        .replace(/[a-f0-9]{32,}/g, '<redacted>');
      process.stderr.write(redacted + '\n');
    }
    throw new Error('Disposable AgentDb Compose operation failed.');
  }
}

async function localDocker() {
  const env = composeEnv();
  await preflightDocker(env);
  const { stdout } = await runCommand(
    dockerBin(env),
    ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    { env, timeoutMs: 15_000 },
  );
  if (!/^(npipe|unix):\/\//.test(stdout.trim()))
    throw new Error('The disposable trial requires a Docker context on the local machine.');
}

function privateSubnet(value) {
  const [ip, prefix, extra] = value.split('/');
  const [a, b, , d] = ip.split('.').map(Number);
  if (
    extra !== undefined ||
    !isIPv4(ip) ||
    !/^2[4-8]$/.test(prefix ?? '') ||
    d % 2 ** (32 - Number(prefix)) !== 0 ||
    !(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))
  )
    throw new Error('Choose an unused private IPv4 network with prefix length 24 through 28.');
  return value;
}

async function start(name, subnet) {
  await localDocker();
  const { stdout } = await runCommand('git', ['rev-parse', 'HEAD'], { cwd: root });
  const revision = stdout.trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Cannot identify AgentDb source revision.');
  const { stdout: changes } = await runCommand(
    'git',
    ['status', '--porcelain=v1', '--untracked-files=normal'],
    { cwd: root },
  );
  if (changes.trim())
    throw new Error('Start from a clean AgentDb checkout to reuse revision-tagged images.');
  if (!existsSync(stateRoot)) mkdirSync(stateRoot, { mode: 0o700 });
  const directory = join(plain(stateRoot, true), name);
  // State is exclusive to this trial. Never adopt or reset a pre-existing stack.
  mkdirSync(directory, { mode: 0o700 });
  const project = 'agentdb-e2e-' + randomBytes(12).toString('hex');
  const adminToken = secret();
  const clientToken = secret();
  // Four-eyes: a rule change of the trial client takes effect once a second identity approves it.
  const checkerToken = secret();
  const imageTag = revision.slice(0, 16);
  ensureEnv(false, 'agentdb', {
    path: join(directory, '.env'),
    overrides: {
      COMPOSE_PROJECT_NAME: project,
      AGENTDB_COMPOSE_OWNER: project,
      AGENTDB_CLEANUP_PERMITTED: 'true',
      AGENTDB_TEST_IDENTITY_TOKENS:
        adminToken +
        ':agentdb.local:platform-admin,' +
        clientToken +
        ':agentdb.local:trial-client,' +
        checkerToken +
        ':agentdb.local:trial-checker',
      AGENTDB_PG_VOLUME: project + '-pg',
      AGENTDB_ARTIFACT_VOLUME: project + '-artifacts',
      AGENTDB_PG_NETWORK: project + '-network',
      POSTGRES_HOST_PORT: '0',
      AGENTDB_API_HOST_PORT: '0',
      AGENTDB_API_PROBE_HOST_PORT: '0',
      AGENTDB_COORDINATOR_PROBE_HOST_PORT: '0',
      AGENTDB_API_METRICS_HOST_PORT: '0',
      AGENTDB_COORDINATOR_METRICS_HOST_PORT: '0',
      AGENTDB_POSTGRES_IMAGE: 'agentdb-e2e-postgres:' + imageTag,
      AGENTDB_SERVICE_IMAGE: 'agentdb-e2e-service:' + imageTag,
      LOCAL_E2E_ADMIN_TOKEN: adminToken,
      LOCAL_E2E_CLIENT_TOKEN: clientToken,
      LOCAL_E2E_CHECKER_TOKEN: checkerToken,
      LOCAL_E2E_LOOP_KEY: secret(),
    },
  });
  if (subnet) {
    writeFileSync(
      join(directory, 'network.yaml'),
      'networks:\n  agentdb:\n    ipam:\n      config:\n        - subnet: ' + subnet + '\n',
      { flag: 'wx', mode: 0o600 },
    );
  }
  save(join(directory, 'session.json'), { name, project, revision, subnet });
  const session = ownedSession(name);
  const env = composeEnv();
  const images = [session.env.AGENTDB_POSTGRES_IMAGE, session.env.AGENTDB_SERVICE_IMAGE];
  const built = await runCommand(dockerBin(env), ['image', 'inspect', ...images], {
    env,
    timeoutMs: 15_000,
  }).then(
    () => true,
    () => false,
  );
  if (!built) await compose(session, ['build', 'postgres', 'migrator']);
  await compose(session, ['up', '-d', '--no-build', '--pull', 'never', '--wait']);
  return readEndpoints(session);
}

async function port(session, service, containerPort) {
  const { stdout } = await compose(session, ['port', service, containerPort]);
  const address = /^127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(stdout.trim());
  if (!address || Number(address[1]) > 65535)
    throw new Error('Expected a nonzero loopback port for ' + service);
  return address[1];
}

async function readEndpoints(session) {
  const apiUrl = 'http://127.0.0.1:' + (await port(session, 'api', '8080'));
  const response = await fetch(apiUrl + '/version', {
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('AgentDb version probe failed.');
  const version = await response.json();
  const ready = {
    agentDbRevision: session.stamp.revision,
    apiUrl,
    version,
    postgresPort: await port(session, 'postgres', '5432'),
  };
  save(join(session.directory, 'ready.json'), ready);
  return ready;
}

function preparedHashes(file) {
  const prepared = json(file);
  const { executableSha256, manifestSha256 } = prepared;
  if (
    prepared.contractVersion !== 'cogit.worker-cohort-prepared.v1' ||
    !hex.test(executableSha256) ||
    !hex.test(manifestSha256) ||
    sha(readFileSync(plain(join(dirname(file), 'executable.json')))) !== executableSha256 ||
    sha(readFileSync(plain(join(dirname(file), 'cogit.yaml')))) !== manifestSha256
  )
    throw new Error('Prepared cohort hashes do not match the selected files.');
  return { executableSha256, manifestSha256 };
}

function modelConfig(file) {
  const { modelKey, inputPerMillion, outputPerMillion, maxRunCost } = json(file);
  const money = /^(?:0|[1-9][0-9]{0,5})(?:\.[0-9]{1,12})?$/;
  if (
    typeof modelKey !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(modelKey) ||
    ![inputPerMillion, outputPerMillion, maxRunCost].every(
      (value) => typeof value === 'string' && money.test(value) && Number(value) > 0,
    )
  )
    throw new Error('Use a model key and positive decimal strings for trial rates and cap.');
  return { modelKey, inputPerMillion, outputPerMillion, maxRunCost };
}

function id(response, key) {
  const value = response[key];
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Invalid AgentDb ' + key);
  return value;
}

async function post(url, path, data, token, idempotencyKey, status) {
  const response = await fetch(url + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + token,
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': 'local-e2e-' + idempotencyKey,
    },
    body: JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status !== status)
    throw new Error(`POST ${path} returned HTTP ${response.status} (expected ${status}).`);
  return response.json();
}

// Owner access on the named fixture container, for fixture rows that have no HTTP operation.
async function ownerSql(session, sql) {
  await compose(
    session,
    [
      'exec',
      '-T',
      'postgres',
      'psql',
      '-X',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      session.env.POSTGRES_USER || 'agentdb_local',
      '-d',
      'agentdb',
    ],
    { stdin: 'SET ROLE agentdb_owner;\n' + sql + '\n', timeoutMs: 30_000 },
  );
}

async function seedPrice(session, model) {
  // There is no HTTP price publication operation. Keep owner access on the
  // named fixture container and let the database validate and hash its row.
  const rates = JSON.stringify({
    [model.modelKey]: {
      inputPerMillion: model.inputPerMillion,
      outputPerMillion: model.outputPerMillion,
    },
  });
  const priceVersion = 'local-e2e-' + sha(rates).slice(0, 24);
  await ownerSql(
    session,
    'INSERT INTO core.model_price_versions ' +
      '(price_version,currency,rates,content_sha256,reviewed_by) VALUES ' +
      `('${priceVersion}','USD','${rates}'::jsonb,decode(repeat('00',32),'hex'),'local-e2e-fixture') ` +
      'ON CONFLICT DO NOTHING;',
  );
  return priceVersion;
}

async function publish(session, preparedFile, modelFile) {
  const hashes = preparedHashes(resolve(preparedFile));
  const model = modelConfig(modelFile);
  const request = { hashes, model };
  const inputPath = join(session.directory, 'publication-input.json');
  if (existsSync(inputPath)) {
    if (JSON.stringify(json(inputPath)) !== JSON.stringify(request))
      throw new Error('Publication changed. Start a new named trial for a new cohort/model.');
  } else {
    writeFileSync(inputPath, JSON.stringify(request) + '\n', { flag: 'wx', mode: 0o600 });
  }
  const { apiUrl } = await readEndpoints(session);
  const admin = (path, body, key, status = 201) =>
    post(apiUrl, '/v1/admin' + path, body, session.env.LOCAL_E2E_ADMIN_TOKEN, key, status);
  const tenant = await admin('/tenants', { slug: 'trial', displayName: 'Local trial' }, 'tenant');
  const tenantId = id(tenant, 'tenantId');
  await admin(
    '/tenants/' + tenantId + '/activate',
    { expectedVersion: tenant.version },
    'activate',
    200,
  );
  const principal = async (subject, kind) =>
    id(
      await admin(
        '/principals/resolve',
        { issuer: 'agentdb.local', subject, kind, displayName: subject },
        subject,
        200,
      ),
      'principalId',
    );
  if (!session.env.LOCAL_E2E_CHECKER_TOKEN)
    throw new Error(
      'This trial predates the rule approver identity. Reset it and start a new trial name.',
    );
  const clientPrincipalId = await principal('trial-client', 'user');
  const checkerPrincipalId = await principal('trial-checker', 'user');
  const agentPrincipalId = await principal('trial-agent', 'agent');
  const workerPrincipalId = await principal('trial-worker', 'service');
  await admin(
    '/memberships',
    { tenantId, principalId: clientPrincipalId, role: 'tenant_admin' },
    'membership',
  );
  await admin(
    '/memberships',
    { tenantId, principalId: checkerPrincipalId, role: 'member' },
    'checker-membership',
  );
  const publisherId = id(
    await admin('/publishers', { slug: 'trial', displayName: 'Local trial' }, 'publisher'),
    'publisherId',
  );
  const definitionId = id(
    await admin(
      '/agent-definitions',
      { publisherId, stableKey: 'trial-agent', displayName: 'Trial agent' },
      'definition',
    ),
    'definitionId',
  );
  const versionId = id(
    await admin(
      '/agent-definitions/' + definitionId + '/versions',
      { versionLabel: '1.0.0', ...hashes },
      'version',
    ),
    'versionId',
  );
  const poolId = id(
    await admin('/pools', { definitionId, versionId, name: 'trial-pool' }, 'pool'),
    'poolId',
  );
  await admin('/pools/' + poolId + '/workers', { principalId: workerPrincipalId }, 'worker');
  const installationId = id(
    await admin(
      '/installations',
      { tenantId, definitionId, versionId, agentPrincipalId },
      'installation',
    ),
    'installationId',
  );
  const deploymentId = id(
    await admin('/deployments', { tenantId, installationId, poolId }, 'deploy'),
    'deploymentId',
  );
  const priceVersion = await seedPrice(session, model);
  // v2 has no settings tables (CONTEXT 3.3): the run spend cap is a typed business rule that
  // denies spend above the cap or off the seeded price version, published over HTTP and bound to
  // the trial agent. The HTTP publish operation validates gate rules (predicate or decision
  // table); `settings.` sets take {kind: settings} values that it does not accept yet. Only a
  // principal with governance.publish may publish, and the change takes effect only once another
  // principal with governance.approve approves it (four-eyes). The fixture grants governance.publish
  // to the trial client and governance.approve to the trial checker on the owned database.
  const grant = (principalId, capability) =>
    ownerSql(
      session,
      // Row security on capability_grants admits the owner only in platform scope.
      "SELECT set_config('agentdb.scope', 'platform', false);\n" +
        'INSERT INTO core.capability_grants (tenant_id, principal_id, capability) ' +
        `SELECT '${tenantId}'::uuid, '${principalId}'::uuid, '${capability}' ` +
        'WHERE NOT EXISTS (SELECT 1 FROM core.capability_grants ' +
        `WHERE tenant_id = '${tenantId}'::uuid AND principal_id = '${principalId}'::uuid ` +
        `AND capability = '${capability}' AND revoked_at IS NULL);`,
    );
  await grant(clientPrincipalId, 'governance.publish');
  await grant(checkerPrincipalId, 'governance.approve');
  const checker = (body, key) =>
    post(apiUrl, '/v1/business-rules/approve', body, session.env.LOCAL_E2E_CHECKER_TOKEN, key, 200);
  const client = (path, body, key, status) =>
    post(apiUrl, path, body, session.env.LOCAL_E2E_CLIENT_TOKEN, key, status);
  const spendSet = await client(
    '/v1/business-rules/publish',
    {
      setKey: 'model-spend.run-cap',
      displayName: 'Trial model spend cap',
      factsSchema: {
        'run.cost': { type: 'decimal', scale: 12 },
        'run.currency': { type: 'enum', values: ['USD'] },
        'run.price_version': { type: 'string' },
      },
      ruleAst: {
        kind: 'predicate',
        when: {
          any: [
            { op: 'gt', field: 'run.cost', value: model.maxRunCost },
            { op: 'neq', field: 'run.price_version', value: priceVersion },
          ],
        },
      },
      effect: 'deny',
      rationale: 'local trial: deny model spend above the run cap or off the seeded price version',
    },
    'spend-cap',
    201,
  );
  if (spendSet.status === 'pending_approval')
    await checker({ versionId: spendSet.versionId }, 'spend-cap-approve-' + spendSet.versionId);
  const spendBinding = await client(
    '/v1/business-rules/bind',
    {
      setKey: 'model-spend.run-cap',
      ...(Number.isSafeInteger(spendSet.version) ? { version: spendSet.version } : {}),
      scopeLevel: 'agent',
      scopeAgentId: agentPrincipalId,
    },
    'spend-cap-bind',
    200,
  );
  if (spendBinding.approval === 'pending_approval')
    await checker(
      { bindingId: spendBinding.bindingId },
      'spend-cap-bind-approve-' + spendBinding.bindingId,
    );
  if (session.env.AGENTDB_WORKER_PRINCIPAL_ID !== workerPrincipalId) {
    const updated = readFileSync(session.path, 'utf8').replace(
      /^AGENTDB_WORKER_PRINCIPAL_ID=.*$/m,
      'AGENTDB_WORKER_PRINCIPAL_ID=' + workerPrincipalId,
    );
    replaceFile(session.path, updated);
  }
  // Reconcile the API container with the real worker identity resolved above.
  await compose(session, [
    'up',
    '-d',
    '--no-build',
    '--pull',
    'never',
    '--wait',
    'api',
    'coordinator',
  ]);
  const ready = await readEndpoints(session);
  const routePath = join(session.directory, 'route.json');
  const route = {
    tenantId,
    installationId,
    definitionId,
    versionId,
    deploymentId,
    poolId,
    agentPrincipalId,
    ...hashes,
  };
  save(routePath, route);
  return { routePath, route, ...ready };
}

async function execWithSession(session, args) {
  const separator = args.indexOf('--');
  const options = args.slice(0, separator);
  const [program, ...childArgs] = args.slice(separator + 1);
  const receipt = options.length === 2 && options[0] === '--receipt' ? options[1] : null;
  const moduleOperator = options.length === 1 && options[0] === '--module-operator';
  if (separator < 0 || !program || (!receipt && !moduleOperator && options.length))
    throw new Error(usage);
  const { apiUrl, version, postgresPort } = json(join(session.directory, 'ready.json'));
  const { tenantId, poolId, installationId } = json(join(session.directory, 'route.json'));
  if (
    !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(apiUrl) ||
    !/^[1-9][0-9]{0,4}$/.test(postgresPort) ||
    ![tenantId, poolId, installationId].every((value) => uuid.test(value))
  )
    throw new Error('Invalid local route state.');
  const apiVersion = version.apiVersion ?? version.api;
  if (typeof apiVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(apiVersion))
    throw new Error('AgentDb did not report an API version.');
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !/^(COGIT_AGENTDB_|AGENTDB_CLIENT_TOKEN$|AGENTDB_DEPLOYMENT_DATABASE_URL$|AGENTDB_DEPLOYMENT_PRINCIPAL_ID$|DATABASE_URL$)/i.test(
          key,
        ),
    ),
  );
  Object.assign(env, {
    COGIT_DEV_MODE: '0',
    COGIT_TENANT_ID: tenantId,
    COGIT_AGENTDB_URL: apiUrl,
    COGIT_AGENTDB_API_VERSION: apiVersion,
    COGIT_AGENTDB_INSTALLATION_ID: installationId,
    COGIT_AGENTDB_POOL_ID: poolId,
    COGIT_AGENTDB_WORKER_TOKEN: session.env.AGENTDB_WORKER_CREDENTIAL,
    COGIT_AGENTDB_LOOP_INTEGRITY_KEY: session.env.LOCAL_E2E_LOOP_KEY,
    AGENTDB_CLIENT_TOKEN: session.env.LOCAL_E2E_CLIENT_TOKEN,
    ...(receipt ? { COGIT_AGENTDB_COHORT_RECEIPT: plain(resolve(receipt)) } : {}),
    ...(moduleOperator
      ? {
          // Explicit local test mapping bootstrapped by this launcher.
          AGENTDB_DEPLOYMENT_PRINCIPAL_ID: '11111111-1111-4111-8111-111111111111',
          AGENTDB_DEPLOYMENT_DATABASE_URL:
            'postgresql://agentdb_migrator:' +
            session.env.AGENTDB_PASSWORD_agentdb_migrator +
            '@127.0.0.1:' +
            postgresPort +
            '/agentdb',
        }
      : {}),
  });
  return new Promise((complete, reject) => {
    const child = spawn(program, childArgs, {
      env,
      stdio: 'inherit',
      shell: false,
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => complete(code ?? 1));
  });
}

async function main([command, name, ...args]) {
  if (!slug.test(name ?? '')) throw new Error(usage);
  if (command === 'start') {
    if (!args.length) return start(name);
    if (args.length === 2 && args[0] === '--subnet') return start(name, privateSubnet(args[1]));
    throw new Error(usage);
  }
  const session = ownedSession(name);
  if (command === 'exec') {
    process.exitCode = await execWithSession(session, args);
    return;
  }
  await localDocker();
  if (command === 'publish' && args.length === 2) return publish(session, ...args);
  if (command === 'restart' && !args.length) {
    await compose(session, ['stop', 'coordinator', 'api', 'postgres']);
    await compose(session, ['up', '-d', '--no-build', '--pull', 'never', '--wait']);
    return readEndpoints(session);
  }
  if (command === 'reset' && !args.length) {
    await compose(session, ['down', '-v']);
    unlinkSync(session.path);
    return { reset: name, retained: session.directory };
  }
  throw new Error(usage);
}

main(process.argv.slice(2))
  .then((result) => {
    if (result) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  })
  .catch((error) => {
    process.stderr.write(
      (error instanceof Error ? error.message : 'Local AgentDb command failed.') + '\n',
    );
    process.exitCode = 1;
  });
