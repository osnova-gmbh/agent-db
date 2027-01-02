// Run after pnpm build, with the canonical client's requirements installed in PYTHON.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, createPublicKey } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, delimiter } from 'node:path';
import {
  AgentDbClient,
  generateMessageRecipient,
  sealMessage,
  openMessage,
} from '../packages/sdk/dist/index.js';
import { verifySealedMessage } from '../packages/contracts/dist/index.js';
import { createAdminHttpServer } from '../services/api/dist/http.js';
import { loadSenders, sealLoadMessage, fixtureSenders } from './message-load/encryption.mjs';
import { a2aSendBody } from './message-load/cogit.mjs';

const sender = { tenantId: randomUUID(), principalId: randomUUID() };
const signing = generateKeyPairSync('ml-dsa-65');
const recipient = generateMessageRecipient();
const pins = { sender: signing.publicKey, recipient: recipient.publicKey };
const marker = randomUUID();
const dir = mkdtempSync(join(tmpdir(), 'sealed-clients-'));
const inbox = new Map();
const recipientId = 'recipient';
const token = 'local-fixture';
const intent = (messageId) => ({
  recipientId,
  messageId,
  operation: 'example.v1',
  expiresAt: new Date(Date.now() + 120000).toISOString(),
  input: { marker },
});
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
      assert.ok(!JSON.stringify(wire).includes(marker));
      inbox.set(wire.messageId, wire);
      return { taskId: randomUUID(), contextId: 'context', state: 'queued', version: 1 };
    },
  },
});
try {
  await server.listen();
  const base = server.address();
  const signingKeyFile = join(dir, 'sender.pem');
  writeFileSync(signingKeyFile, signing.privateKey.export({ format: 'pem', type: 'pkcs8' }), {
    mode: 0o600,
  });
  const record = {
    ...sender,
    recipientId,
    signingKeyFile,
    recipientKey: Buffer.from(recipient.publicKey).toString('base64url'),
  };
  const config = join(dir, 'sender.json');
  writeFileSync(config, JSON.stringify(record), { mode: 0o600 });
  const client = new AgentDbClient({ baseUrl: base });
  const options = { bearerToken: token, idempotencyKey: randomUUID() };
  await assert.rejects(client.acceptMessage(intent('plain'), options), /validation_failed/);
  assert.equal(inbox.size, 0);
  const submit = async (wire) =>
    assert.equal((await client.acceptMessage(wire, options)).state, 'queued');
  await submit(sealMessage(sender, intent('sdk'), signing.privateKey, recipient.publicKey));
  const target = {
    senders: loadSenders([{ ...record, token }], recipientId),
    recipient: recipientId,
    operation: 'example.v1',
  };
  for (const id of ['direct-load', 'gateway-format']) {
    const body = intent(id);
    const wire = sealLoadMessage(target, token, id, body.expiresAt, body.input);
    if (id === 'gateway-format') {
      const a2a = a2aSendBody(wire);
      assert.ok(!JSON.stringify(a2a).includes(marker));
      const { messageId, parts } = a2a.message;
      await submit({ recipientId, messageId, ...parts[0].data });
    } else await submit(wire);
  }
  const fixture = fixtureSenders([{ ...sender, token }], recipientId);
  const local = sealLoadMessage(
    { ...target, senders: fixture.senders },
    token,
    'fixture',
    intent('fixture').expiresAt,
    { marker },
  );
  assert.deepEqual(
    openMessage(sender, local, createPublicKey(fixture.pins[0].sender), fixture.recipient.secretKey)
      .input,
    { marker },
  );
  for (const kind of ['interim', 'canonical']) {
    const program = `
import json,sys,subprocess
kind,base,token,config,node=sys.argv[1:]
plain=json.load(sys.stdin)
wire=json.loads(subprocess.run([node,'scripts/seal-message.mjs',config],input=json.dumps(plain),text=True,capture_output=True,check=True).stdout)
assert plain['input']['marker'] not in json.dumps(wire)
if kind=='canonical':
    from agentdb_client import Configuration,ApiClient
    from agentdb_client.api.client_api import ClientApi
    from agentdb_client.models.message_intent import MessageIntent
    with ApiClient(Configuration(host=base,access_token=token,retries=0)) as api:
        result=ClientApi(api).accept_message(kind,MessageIntent.model_validate(wire))
else:
    from agentdb.generated import AgentDbClient,AgentDbRequestOptions,MessageIntent
    api=AgentDbClient(base)
    options=AgentDbRequestOptions(bearer_token=token,idempotency_key=kind)
    try:
        api.acceptMessage(MessageIntent(**plain),options)
    except ValueError:
        pass
    else:
        raise AssertionError('unencrypted body accepted')
    result=api.acceptMessage(MessageIntent(**wire),options)
assert result.state=='queued'
`;
    const call = promisify(execFile)(
      process.env.PYTHON || 'python',
      ['-c', program, kind, base, token, config, process.execPath],
      {
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: '1',
          PYTHONPATH: ['clients/python', 'clients/python-canonical']
            .map((p) => resolve(p))
            .join(delimiter),
        },
      },
    );
    call.child.stdin.end(JSON.stringify(intent(kind)));
    await call;
  }
  assert.deepEqual(
    [...inbox.keys()],
    ['sdk', 'direct-load', 'gateway-format', 'interim', 'canonical'],
  );
  for (const [id, wire] of inbox) {
    assert.throws(() => openMessage(sender, wire, signing.publicKey, pins.recipient));
    assert.throws(() =>
      openMessage(sender, wire, signing.publicKey, generateMessageRecipient().secretKey),
    );
    assert.deepEqual(openMessage(sender, wire, signing.publicKey, recipient.secretKey).input, {
      marker,
    });
    console.log('PASS', id, 'sealed HTTP admission and recipient decryption');
  }
} finally {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
