import { createServer, request } from 'node:http';
import { unlink } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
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

/** Standalone keeps the migrator login in a separate process. Only the API shares its socket. */
export function moduleControlRuntime(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
): ModuleControlRuntime {
  const socketPath = env['AGENTDB_MODULE_SOCKET'];
  return {
    async apply(input) {
      if (!socketPath) {
        const runner = localRunner(config, env);
        return applyTenantModule(runner.withMigrator, runner.config, input);
      }
      const body = JSON.stringify(input);
      const response = await new Promise<string>((resolve, reject) => {
        const req = request(
          {
            socketPath,
            path: '/apply',
            method: 'POST',
            headers: { 'content-length': Buffer.byteLength(body) },
          },
          (res) => {
            void text(res).then(resolve, reject);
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

export async function serveModuleControl(config: AgentDbDeploymentConfig, env: NodeJS.ProcessEnv) {
  const socket = secretValue(env, 'AGENTDB_MODULE_SOCKET');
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
  server.listen(socket);
  // As container PID 1, drain in-flight module applications on Docker stop.
  process.once('SIGTERM', () => {
    server.close();
  });
}
