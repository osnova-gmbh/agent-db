import { vi } from 'vitest';

// Opt-in for an already provisioned disposable local PostgreSQL container.
// The ordinary test path continues to own the container lifecycle.
vi.mock('../../scripts/compose.mjs', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../scripts/compose.mjs')>();
  if (process.env['AGENTDB_TEST_EXISTING_POSTGRES'] !== '1') return original;
  const { readFile } = await import('node:fs/promises');
  const { default: pg } = await import('pg');
  const text = await readFile(new URL('../../infra/compose/.env', import.meta.url), 'utf8');
  const values = Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => {
        const split = line.indexOf('=');
        return [line.slice(0, split), line.slice(split + 1).replace(/^['"]|['"]$/g, '')];
      }),
  );
  return {
    ...original,
    composeReset: async () => undefined,
    composeUp: async () => undefined,
    composeQuery: async (sql: string, options: { env: Record<string, string> }) => {
      const port = Number(options.env.POSTGRES_HOST_PORT);
      if (![55522, 55524].includes(port))
        throw new Error('Existing test database port is not allowlisted');
      const client = new pg.Client({
        host: '127.0.0.1',
        port,
        user: values.POSTGRES_USER ?? 'postgres',
        password: values.POSTGRES_PASSWORD,
        database: values.POSTGRES_DB ?? 'agentdb',
        connectionTimeoutMillis: 3000,
      });
      await client.connect();
      try {
        return await client.query(sql);
      } finally {
        await client.end();
      }
    },
  };
});
