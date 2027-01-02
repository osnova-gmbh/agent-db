// Local endpoint bridge for clients without a native hybrid KEM. Keep input off argv.
// Configuration and private key paths belong to the caller, never the relay.
import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sealMessage } from '../packages/sdk/dist/index.js';

try {
  const { tenantId, principalId, signingKeyFile, recipientKey, recipientId } = JSON.parse(
    readFileSync(process.argv[2], 'utf8'),
  );
  const intent = JSON.parse(readFileSync(0, 'utf8'));
  if (!recipientId || intent.recipientId !== recipientId) throw new Error();
  const wire = sealMessage(
    { tenantId, principalId },
    intent,
    createPrivateKey(readFileSync(signingKeyFile)),
    Buffer.from(recipientKey, 'base64url'),
  );
  process.stdout.write(JSON.stringify(wire));
} catch {
  console.error('Unable to seal message. Check the local endpoint configuration and input.');
  process.exitCode = 1;
}
