import { generateKeyPairSync } from 'node:crypto';
import type { MessageIntent, RequestIdentity } from '@agentdb/contracts';
import {
  generateMessageRecipient,
  sealMessage,
  openMessage,
} from '../../packages/sdk/src/payload-session.ts';
const signing = generateKeyPairSync('ml-dsa-65');
const recipient = generateMessageRecipient();
export const messageKeys = () => ({ sender: signing.publicKey, recipient: recipient.publicKey });
const sender = (identity: Pick<RequestIdentity, 'tenantId' | 'principalId'>) => ({
  tenantId: identity.tenantId!,
  principalId: identity.principalId,
});
export const sealed = (
  identity: Pick<RequestIdentity, 'tenantId' | 'principalId'>,
  intent: MessageIntent,
) => sealMessage(sender(identity), intent, signing.privateKey, recipient.publicKey);
export const opened = (
  identity: Pick<RequestIdentity, 'tenantId' | 'principalId'>,
  intent: MessageIntent,
) => openMessage(sender(identity), intent, signing.publicKey, recipient.secretKey);
