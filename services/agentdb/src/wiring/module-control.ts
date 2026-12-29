import { createServer, request, type IncomingMessage, type Server } from 'node:http';
import { chmod, lstat, stat, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { text } from 'node:stream/consumers';

/** Explicit upper bound for replies from the local module-control Unix socket. */
export const MAX_MODULE_CONTROL_RESPONSE_BYTES = 262_144;
export const MODULE_CONTROL_TIMEOUT_MS = 120_000;

function readBoundedSocketResponse(res: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    res.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.byteLength;
      if (size > maxBytes) {
        res.destroy();
        fail(new CommandError('internal_error', 'module control response exceeded byte limit'));
        return;
      }
      chunks.push(buf);
    });
    res.on('error', (error) => fail(error));
    res.on('aborted', () =>
      fail(new CommandError('internal_error', 'module control response aborted')),
    );
    res.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, size).toString('utf8'));
    });
  });
}
import {
  adaptMigratorClient,
  applyTenantModule,
  CommandError,
  type ApplyTenantModuleInput,
  type ModuleControlRuntime,
} from '@agentdb/database';
import { withMigratorClient, type AgentDbDeploymentConfig } from '@agentdb/deployment';
import { pqPostgresTls } from '@agentdb/platform-runtime';
import { secretValue } from './env.js';

function localRunner(config: AgentDbDeploymentConfig, env: NodeJS.ProcessEnv) {
  const ssl = pqPostgresTls(env);
  return {
    withMigrator: adaptMigratorClient(withMigratorClient),
    config: {
      host: config.core.host,
      port: config.core.port,
      database: config.core.database,
      user: config.migrator.role,
      password: secretValue(env, config.migrator.password.envVar),
      ...(ssl ? { ssl } : {}),
    },
  };
}

type ModuleRunner = typeof localRunner;

/**
 * Standalone keeps the migrator login in a separate process. Only the API shares its socket.
 * On Windows the API never applies modules: a configured socket refuses the API start, and
 * without one every apply is refused before the migrator login is read.
 */
export function moduleControlRuntime(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  runner: ModuleRunner = localRunner,
): ModuleControlRuntime {
  const socketPath = env['AGENTDB_MODULE_SOCKET'];
  if (socketPath) assertModuleSocketPlatform(platform);
  if (platform === 'win32')
    return {
      async apply() {
        throw new CommandError('module_control_unavailable', MODULE_SOCKET_WINDOWS_REFUSAL);
      },
    };
  return {
    async apply(input) {
      if (!socketPath) {
        const local = runner(config, env);
        return applyTenantModule(local.withMigrator, local.config, input);
      }
      await assertPrivateModuleSocket(socketPath);
      const body = JSON.stringify(input);
      const response = await new Promise<string>((resolve, reject) => {
        const req = request(
          {
            socketPath,
            path: '/apply',
            method: 'POST',
            signal: AbortSignal.timeout(MODULE_CONTROL_TIMEOUT_MS),
            headers: { 'content-length': Buffer.byteLength(body) },
          },
          (res) => {
            void readBoundedSocketResponse(res, MAX_MODULE_CONTROL_RESPONSE_BYTES).then(
              resolve,
              reject,
            );
          },
        );
        req.on('error', reject);
        req.end(body);
      });
      const reply = JSON.parse(response) as { error?: string; result?: unknown };
      if (reply.error) throw new CommandError(reply.error);
      return reply.result;
    },
  };
}

/**
 * The module-control socket carries no credential of its own: the API has authenticated the
 * caller and resolved tenantId and actorPrincipalId before it forwards an apply, and the
 * server runs that apply as the migrator. Node has no SO_PEERCRED, so the peer check is the
 * filesystem: the socket's directory must be a real directory owned by this process's user
 * with no group or world write bit, and the socket itself is created 0600, so only processes
 * running as that same user (the API and module-control containers share uid 10001) can
 * connect. The server refuses to start otherwise.
 */
export const MODULE_SOCKET_MODE = 0o600;

/**
 * Module control runs in the Linux service image (Compose shares the socket volume between the
 * API and module-control containers). On Windows a socket path is a named pipe, not a file:
 * Node cannot listen on a filesystem path there, and the file ownership and mode checks that
 * keep the socket private have no meaning, while Node cannot set a pipe's security descriptor.
 * Applying in the API process instead would put the owner-capable migrator login into the API.
 * So module control is refused on win32, fail closed, with or without AGENTDB_MODULE_SOCKET.
 */
export const MODULE_SOCKET_WINDOWS_REFUSAL =
  'module control is not supported on Windows: the module-control socket rests on POSIX file ownership and modes, and the API never holds the migrator login. Run module control in the Linux service image.';

export function assertModuleSocketPlatform(platform: NodeJS.Platform = process.platform): void {
  if (platform === 'win32') throw new Error(MODULE_SOCKET_WINDOWS_REFUSAL);
}

function currentUid(): number | undefined {
  return typeof process.getuid === 'function' ? process.getuid() : undefined;
}

export async function assertPrivateModuleSocketDirectory(
  socketPath: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  assertModuleSocketPlatform(platform);
  const directory = dirname(socketPath);
  const info = await lstat(directory);
  if (!info.isDirectory()) {
    throw new Error('module-control socket directory must be a directory');
  }
  const uid = currentUid();
  if (uid !== undefined && info.uid !== uid) {
    throw new Error('module-control socket directory must be owned by the service user');
  }
  if ((info.mode & 0o022) !== 0) {
    throw new Error('module-control socket directory must not be group or world writable');
  }
}

/** The client side: talk only to a 0600 socket owned by this user in a private directory. */
export async function assertPrivateModuleSocket(socketPath: string): Promise<void> {
  await assertPrivateModuleSocketDirectory(socketPath);
  const info = await stat(socketPath);
  const uid = currentUid();
  if (!info.isSocket() || (uid !== undefined && info.uid !== uid) || (info.mode & 0o077) !== 0) {
    throw new CommandError('module_control_unavailable');
  }
}

export async function serveModuleControl(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
): Promise<Server> {
  const socket = secretValue(env, 'AGENTDB_MODULE_SOCKET');
  await assertPrivateModuleSocketDirectory(socket);
  const runner = localRunner(config, env);
  await unlink(socket).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const server = createServer(async (req, res) => {
    try {
      if (
        req.method !== 'POST' ||
        req.url !== '/apply' ||
        !(Number(req.headers['content-length']) <= 4 * 1024 * 1024)
      )
        throw new CommandError('validation_failed');
      const input = JSON.parse(await text(req)) as ApplyTenantModuleInput;
      const result = await applyTenantModule(runner.withMigrator, runner.config, input);
      res.end(JSON.stringify({ result }));
    } catch (error) {
      res.end(
        JSON.stringify({ error: error instanceof CommandError ? error.code : 'internal_error' }),
      );
    }
  });
  // The umask applies when the socket file is bound, so it never exists with wider modes;
  // the chmod and the check below confirm 0600 before the server is handed back.
  const listening = new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      resolve();
    });
  });
  // A Unix-socket listen binds synchronously, so the umask is restored at once.
  const previousUmask = process.umask(0o177);
  try {
    server.listen(socket);
  } finally {
    process.umask(previousUmask);
  }
  await listening;
  try {
    await chmod(socket, MODULE_SOCKET_MODE);
    await assertPrivateModuleSocket(socket);
  } catch (error) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw error;
  }
  // As container PID 1, drain in-flight module applications on Docker stop.
  process.once('SIGTERM', () => {
    server.close();
  });
  return server;
}
