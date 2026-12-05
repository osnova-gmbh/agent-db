import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AgentDbClient } from '../../packages/sdk/src/index.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const taskId = '11111111-1111-4111-8111-111111111111';
const recipientId = 'partner:lab';

describe('messaging read query contract', () => {
  it('declares recipient selection and bounded pagination in OpenAPI', () => {
    const spec = JSON.parse(
      readFileSync(new URL('../../docs/openapi.json', import.meta.url), 'utf8'),
    );
    for (const route of ['/v1/messages', '/v1/messages/{taskId}']) {
      expect(spec.paths[route].get.parameters).toContainEqual(
        expect.objectContaining({
          name: 'recipientId',
          in: 'query',
          required: true,
        }),
      );
    }
    expect(spec.paths['/v1/messages'].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 100 },
        }),
        expect.objectContaining({
          name: 'after',
          in: 'query',
          schema: { $ref: '#/components/schemas/AgentDbId' },
        }),
      ]),
    );
  });

  it('sends the selector and page cursor from the TypeScript client', async () => {
    const urls: URL[] = [];
    const client = new AgentDbClient({
      baseUrl: 'http://127.0.0.1:9',
      fetchImpl: async (url) => {
        urls.push(new URL(String(url)));
        return new Response(JSON.stringify({ tasks: [], totalSize: 0 }), { status: 200 });
      },
    });
    await client.getMessage({ taskId }, { recipientId });
    await client.listMessages({ recipientId, limit: 1, after: taskId });
    expect(urls[0]?.pathname).toBe(`/v1/messages/${taskId}`);
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({ recipientId });
    expect(urls[1]?.pathname).toBe('/v1/messages');
    expect(Object.fromEntries(urls[1]!.searchParams)).toEqual({
      recipientId,
      limit: '1',
      after: taskId,
    });
  });

  it('sends the selector and cursor from the interim Python client', () => {
    const script = `
from agentdb.generated import AgentDbClient
class Probe(AgentDbClient):
    def _request(self, method, path, body, auth, options, **kwargs):
        calls.append((method, path, kwargs['params']))
        return {'tasks': [], 'totalSize': 0} if path == '/v1/messages' else {'taskId': '${taskId}', 'contextId': 'ctx', 'state': 'completed', 'version': 1}
calls = []
client = Probe('http://127.0.0.1:9')
client.getMessage('${taskId}', '${recipientId}')
client.listMessages('${recipientId}', limit=1, after='${taskId}')
assert calls == [('GET', '/v1/messages/${taskId}', {'recipientId': '${recipientId}'}), ('GET', '/v1/messages', {'recipientId': '${recipientId}', 'limit': '1', 'after': '${taskId}'})]
`;
    expect(() =>
      execFileSync('python', ['-c', script], {
        cwd: root,
        env: { ...process.env, PYTHONPATH: `${root}/clients/python`, PYTHONDONTWRITEBYTECODE: '1' },
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });
});
