import { describe, expect, it, vi } from 'vitest';
import { createAgentDbFetch } from '../../vendor/shadow-clientgen/typescript/runtime.ts';

describe('shadow clientgen runtime retry', () => {
  it('creates a fresh timeout signal for each retry attempt', async () => {
    const timeoutSpy = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => new AbortController().signal);
    try {
      let calls = 0;
      const fetchApi = vi.fn(async () => {
        calls += 1;
        if (calls < 3) {
          throw Object.assign(new Error('timed out'), { name: 'AbortError' });
        }
        return new Response('ok', { status: 200 });
      });

      const agentFetch = createAgentDbFetch({ fetchApi, retries: 2, timeoutMs: 50 });
      const response = await agentFetch('https://example.test/resource');
      expect(response.status).toBe(200);
      expect(fetchApi).toHaveBeenCalledTimes(3);
      expect(timeoutSpy).toHaveBeenCalledTimes(3);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('preserves caller cancellation without retrying', async () => {
    const fetchApi = vi.fn(async (_input, init?: RequestInit) => {
      if (init?.signal?.aborted) {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }
      return new Response('ok', { status: 200 });
    });
    const controller = new AbortController();
    controller.abort(new DOMException('caller aborted', 'AbortError'));

    const agentFetch = createAgentDbFetch({ fetchApi, retries: 2 });
    await expect(
      agentFetch('https://example.test/resource', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AgentDbFetchError' });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
});
