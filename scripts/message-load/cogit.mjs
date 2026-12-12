// The cogit-core gateway path for the whole-flow load test:
//
//   A2A client -> cogit-messaging gateway -> AgentDB API (admit) -> outbox -> batched
//   dispatcher (claim) -> cogit-core adapter (adapters/index.mjs) -> cogit-message-peer
//   child -> echo-peer-fixture -> settle
//
// Needs a cogit-core checkout (main 4b2fecb4 or later) with `npm ci` run in
// packages/agent-messaging, and its four Go commands built into one folder:
//
//   cd <cogit-core>/packages/agent-messaging/go
//   for c in cogit-messaging cogit-message-peer echo-peer-fixture token-fixture; do
//     CGO_ENABLED=0 go build -trimpath -o <bin>/$c ./cmd/$c; done
//
// Callers sign in to the gateway with ML-DSA-65 tokens from token-fixture; the
// gateway calls AgentDB with each caller's AgentDB bearer token. Every key and token
// is generated for the run and lives only in the run's state folder.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

export const COGIT_RECIPIENT = 'echo';
export const COGIT_OPERATION = 'echo.v1';

/** Starts the echo recipient and writes the adapter configuration; the message host loads the adapter. */
export async function prepareCogitDelivery({
  cogitCore,
  bin,
  stack,
  dir,
  echoDelayMs = 0,
  inflight = 256,
}) {
  const messaging = join(cogitCore, 'packages/agent-messaging');
  const work = join(dir, 'cogit');
  await mkdir(work, { recursive: true, mode: 0o700 });
  const peerToken = randomBytes(32).toString('hex');
  const echo = spawn(
    join(bin, 'echo-peer-fixture'),
    ['-token-env', 'LOAD_ECHO_TOKEN', '-delay-ms', String(echoDelayMs)],
    {
      env: { PATH: process.env.PATH, LOAD_ECHO_TOKEN: peerToken },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  const [first] = await once(createInterface({ input: echo.stdout }), 'line');
  const endpoint = JSON.parse(first).url;
  // The gateway's echo recipient: its operations and input schema.
  const { echoRecipient } = await import(
    pathToFileURL(join(messaging, 'test/blackbox/support/gateway.mjs')).href
  );
  const registryFile = join(work, 'echo-registry.json');
  await writeFile(registryFile, JSON.stringify(echoRecipient));
  // A loopback http endpoint never reads the trust file; the schema still requires one.
  const trustFile = join(work, 'unused-trust.pem');
  await writeFile(trustFile, '');
  const config = {
    version: 1,
    limits: {
      requestBytes: 65536,
      responseBytes: 1048576,
      requestTimeoutMs: 30000,
      peerTimeoutMs: 20000,
      startupTimeoutMs: 10000,
      shutdownTimeoutMs: 10000,
      // At least the dispatcher's attempts in flight (cogit-core load-test runbook).
      maxConcurrentRequests: inflight,
      maxProcesses: 64,
    },
    peers: [
      {
        id: COGIT_RECIPIENT,
        endpoint,
        registryFile,
        trustFile,
        allowLoopback: true,
        program: { executable: join(bin, 'cogit-message-peer'), args: [], inheritEnv: [] },
        callers: stack.identities.map((i) => ({
          tenantId: i.tenantId,
          principalId: i.principalId,
          credential: { env: 'LOAD_ECHO_PEER_TOKEN' },
        })),
      },
    ],
  };
  const configFile = join(work, 'adapter.json');
  await writeFile(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });
  return {
    adapterModule: join(messaging, 'adapters/index.mjs'),
    env: { AGENTDB_MESSAGE_ADAPTER_CONFIG: configFile, LOAD_ECHO_PEER_TOKEN: peerToken },
    async stop() {
      echo.kill('SIGTERM');
      await once(echo, 'exit').catch(() => undefined);
    },
  };
}

/** Starts the gateway in front of the AgentDB API at `backendUrl`; returns its base URL and caller tokens. */
export async function startCogitGateway({
  cogitCore,
  bin,
  stack,
  backendUrl,
  writeConcurrency,
  requestLog,
}) {
  if (requestLog !== undefined && !['all', 'problems'].includes(requestLog))
    throw new Error('--gateway-request-log is "all" or "problems"');
  process.env.COGIT_MESSAGING_BIN = join(bin, 'cogit-messaging');
  process.env.COGIT_TOKEN_FIXTURE_BIN = join(bin, 'token-fixture');
  const support = join(cogitCore, 'packages/agent-messaging/test/blackbox/support');
  const gw = await import(pathToFileURL(join(support, 'gateway.mjs')).href);
  const tokens = await import(pathToFileURL(join(support, 'tokens.mjs')).href);
  const callers = stack.identities.map((i) =>
    gw.caller(i.subject, {
      tenantId: i.tenantId,
      principalId: i.principalId,
      backendToken: i.token,
      // Far above the load: the gateway's per-caller limiter is not what is measured.
      rate: { perSecond: 10000, burst: 100000 },
    }),
  );
  const files = await gw.writeGatewayFiles({
    shape: 'contract',
    callers,
    jwks: { keys: [] },
    backendUrl,
    limits: {
      payloadBytes: 16384,
      requestConcurrency: 1024,
      readConcurrency: 64,
      // At most AgentDB's maxConcurrentAdmissions (gateway go/config.go).
      writeConcurrency,
      callerRatePerSecond: 10000,
      callerBurst: 100000,
      requestTimeoutMs: 30000,
      perCallerBacklog: 100000,
    },
    configExtra: requestLog === undefined ? {} : { requestLog },
  });
  const signer = await tokens.mldsa(files.dir);
  await tokens.writeJwks(files.file('jwks.json'), signer);
  const gateway = await gw.startGateway(files);
  const signed = [];
  for (const c of callers)
    signed.push(
      await signer.sign(
        tokens.claims({
          issuer: gw.ISSUER,
          audience: gw.AUDIENCE,
          subject: c.subject,
          expiresIn: 3600,
        }),
      ),
    );
  return {
    base: gateway.url,
    tokens: signed,
    profile: gw.PROFILE,
    pid: gateway.child.pid,
    async stop() {
      await gw.stop(gateway);
      await files.cleanup();
    },
  };
}

/** One A2A send, returning immediately once AgentDB admitted the message. */
export function a2aSendBody({ messageId, operation, input, expiresAt }) {
  return {
    message: { messageId, role: 'ROLE_USER', parts: [{ data: { operation, input, expiresAt } }] },
    configuration: { returnImmediately: true },
  };
}
