// Fixture recipient for the messaging load harness, loaded by the message host as its
// adapter module. It accepts every message at once, in process, so a run measures the
// AgentDB path (admission, outbox, claim, settlement) and not a recipient.
//
// The first delivery time of each message is kept in memory and served as JSON on
// 127.0.0.1:$LOAD_FIXTURE_PORT/deliveries, so the load generator can compute
// end-to-end latency. Harness use only; never install it in a deployment.
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const RECIPIENT = process.env['LOAD_FIXTURE_RECIPIENT'] ?? 'load-echo';
const DESTINATION = process.env['LOAD_FIXTURE_DESTINATION'] ?? 'b'.repeat(64);

export async function createAdapters() {
  /** messageId -> epoch ms of the first delivery attempt. */
  const keys = new Map(
    JSON.parse(readFileSync(process.env.LOAD_FIXTURE_PINS, 'utf8')).map(
      ({ tenantId, principalId, sender, recipient }) => [
        tenantId + ':' + principalId,
        { sender: createPublicKey(sender), recipient: Buffer.from(recipient, 'base64url') },
      ],
    ),
  );
  let delivered = new Map();
  let attempts = 0;
  const server = createServer((req, res) => {
    if (req.url === '/deliveries') {
      const body = JSON.stringify({ attempts, delivered: Object.fromEntries(delivered) });
      res.writeHead(200, { 'content-type': 'application/json' }).end(body);
    } else if (req.url === '/reset' && req.method === 'POST') {
      delivered = new Map();
      attempts = 0;
      res.writeHead(204).end();
    } else res.writeHead(404).end();
  });
  const port = Number(process.env['LOAD_FIXTURE_PORT'] ?? '0');
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    externalRecipients: [
      {
        id: RECIPIENT,
        destinationId: DESTINATION,
        operations: ['echo.v1'],
        messageKeys: ({ tenantId, principalId }) => keys.get(tenantId + ':' + principalId),
        async acceptOrInspect(_identity, intent) {
          attempts++;
          if (!delivered.has(intent.messageId)) delivered.set(intent.messageId, Date.now());
          return { state: 'completed', nativeWorkId: 'echo-' + intent.messageId, version: 1 };
        },
      },
    ],
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
