const UUID = '[0-9a-f-]{36}';

type CommandFn = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;

type QueryFn = (
  name: string,
  input: Record<string, unknown>,
) => Promise<{ status: number; body: unknown }>;

export async function dispatchQueueHttp(
  method: string,
  path: string,
  command: CommandFn,
  query: QueryFn,
  listQuery: Record<string, unknown>,
): Promise<{ status: number; body: unknown } | undefined> {
  if (method === 'GET' && path === '/v1/queue/items') {
    return query('queue.items', listQuery);
  }
  if (method === 'GET' && path === '/v1/queue/dead-letter') {
    return query('queue.dead_letter', listQuery);
  }
  const redrive = new RegExp(`^/v1/queue/dead-letter/(${UUID})/redrive$`).exec(path);
  if (method === 'POST' && redrive) {
    return command('queue.redrive', { workItemId: redrive[1] }, 200);
  }
  return undefined;
}
