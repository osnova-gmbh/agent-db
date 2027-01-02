import { sealed } from './message-encryption.fixture.ts';
import { describe, expect, it, vi } from 'vitest';
import type { ApiMessagingPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { dispatchMessagingHttp } from '../../services/api/src/messaging-routes.ts';

const identity: RequestIdentity = { scope: 'tenant', tenantId: 't', principalId: 'p' };
const task = '00000000-0000-0000-0000-000000000000';
const port = () =>
  ({
    capability: 'api-messaging',
    accept: vi.fn(async () => ({})),
    get: vi.fn(async () => ({})),
    list: vi.fn(async () => ({})),
    cancel: vi.fn(async () => ({})),
  }) as unknown as ApiMessagingPort;

describe('messaging HTTP routes reject malformed input as validation failures', () => {
  it.each([null, [], 'text', 7])('cancel body %j is a 400, not a crash', async (body) => {
    const p = port();
    await expect(
      dispatchMessagingHttp(
        'POST',
        new URL(`http://x/v1/messages/${task}/cancel`),
        identity,
        body,
        p,
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(p.cancel).not.toHaveBeenCalled();
  });

  it.each(['abc', '', '0', '-1', '1e3', '1.5', '1000'])(
    'page size %j is rejected at the route',
    async (limit) => {
      const p = port();
      await expect(
        dispatchMessagingHttp(
          'GET',
          new URL(`http://x/v1/messages?recipientId=r&limit=${limit}`),
          identity,
          undefined,
          p,
        ),
      ).rejects.toMatchObject({ code: 'validation_failed' });
      expect(p.list).not.toHaveBeenCalled();
    },
  );

  it('passes a valid page size through as an integer', async () => {
    const p = port();
    await dispatchMessagingHttp(
      'GET',
      new URL('http://x/v1/messages?recipientId=r&limit=50'),
      identity,
      undefined,
      p,
    );
    expect(p.list).toHaveBeenCalledWith(identity, 'r', 50, undefined);
  });

  it.each([
    'GET /v1/messages/------------------------------------',
    'GET /v1/messages/ZZZZZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZZZZZZZZZ',
    'POST /v1/messages/not-a-uuid/cancel',
    'GET /v1/messages?recipientId=r&after=not-a-uuid',
  ])('non-UUID task identity %s is a 400 before any port call', async (route) => {
    const [method, path] = route.split(' ') as [string, string];
    const p = port();
    await expect(
      dispatchMessagingHttp(
        method,
        new URL('http://x' + path),
        identity,
        { recipientId: 'r', messageId: 'm' },
        p,
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    for (const fn of ['get', 'list', 'cancel'] as const) expect(p[fn]).not.toHaveBeenCalled();
  });
});

describe('messaging HTTP response headers', () => {
  const inbound = `00-${'1a'.repeat(16)}-${'2b'.repeat(8)}-01`;
  const message = sealed(identity, {
    recipientId: 'r',
    messageId: 'm',
    operation: 'op.v1',
    input: {},
    expiresAt: '2030-01-01T00:00:00.000Z',
  });

  it('answers an accept with the replay signal and continues the inbound trace', async () => {
    for (const replay of [false, true]) {
      const p = port();
      vi.mocked(p.accept).mockImplementation(async (_identity, _intent, context) => {
        expect(context?.traceparent?.slice(0, 35)).toBe(inbound.slice(0, 35));
        expect(context?.traceparent).not.toBe(inbound);
        context!.replay = replay;
        return {} as never;
      });
      const result = await dispatchMessagingHttp(
        'POST',
        new URL('http://x/v1/messages'),
        identity,
        message,
        p,
        { traceparent: inbound },
      );
      expect(result?.headers?.['x-agentdb-message-replay']).toBe(String(replay));
      expect(result?.body).toEqual({});
    }
  });

  it('returns the stored trace on get and cancel and no replay header there', async () => {
    const stored = `00-${'3c'.repeat(16)}-${'4d'.repeat(8)}-01`;
    const p = port();
    const note = async (...args: unknown[]) => {
      (args.at(-1) as { messageTraceparent?: string }).messageTraceparent = stored;
      return {} as never;
    };
    vi.mocked(p.get).mockImplementation(note);
    vi.mocked(p.cancel).mockImplementation(note);
    const got = await dispatchMessagingHttp(
      'GET',
      new URL(`http://x/v1/messages/${task}?recipientId=r`),
      identity,
      undefined,
      p,
    );
    expect(got?.headers).toEqual({ 'x-agentdb-message-traceparent': stored });
    const cancelled = await dispatchMessagingHttp(
      'POST',
      new URL(`http://x/v1/messages/${task}/cancel`),
      identity,
      { recipientId: 'r', messageId: 'm' },
      p,
    );
    expect(cancelled?.headers).toEqual({ 'x-agentdb-message-traceparent': stored });
  });

  it('starts a new trace for a malformed inbound traceparent', async () => {
    const p = port();
    let seen: string | undefined;
    vi.mocked(p.accept).mockImplementation(async (_identity, _intent, context) => {
      seen = context?.traceparent;
      return {} as never;
    });
    await dispatchMessagingHttp('POST', new URL('http://x/v1/messages'), identity, message, p, {
      traceparent: 'not-a-trace',
    });
    expect(seen).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });
});
