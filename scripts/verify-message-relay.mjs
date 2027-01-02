// Child fixture. The only provisioned keys are public and sent over IPC.
import assert from 'node:assert/strict';
import { createPublicKey, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { generateMessageRecipient, openMessage } from '../packages/sdk/dist/index.js';
import { verifySealedMessage } from '../packages/contracts/dist/index.js';
import { createAdminHttpServer } from '../services/api/dist/http.js';

const [{ sender, signing, recipient }] = await once(process, 'message');
const pins = { sender: createPublicKey(signing), recipient: Buffer.from(recipient, 'base64url') };
const unrelated = generateMessageRecipient();
const server = createAdminHttpServer({
  port: 0,
  host: '127.0.0.1',
  auth: {
    requestAuthentication: {
      authenticate: async () => ({
        ...sender,
        scope: 'tenant',
        requestId: randomUUID(),
        correlationId: randomUUID(),
      }),
    },
  },
  messaging: {
    capability: 'api-messaging',
    async accept(identity, wire) {
      verifySealedMessage(identity, wire, pins);
      assert.throws(() => openMessage(sender, wire, pins.sender, pins.recipient));
      assert.throws(() => openMessage(sender, wire, pins.sender, unrelated.secretKey));
      process.send({ wire });
      return { taskId: randomUUID(), contextId: 'context', state: 'queued', version: 1 };
    },
  },
});
await server.listen();
process.send({ base: server.address() });
await once(process, 'disconnect');
await server.close();
