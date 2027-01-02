import {
  verifySealedMessage,
  type MessageIntent,
  type MessagePins,
  type MessageSender,
  type RequestIdentity,
} from '@agentdb/application';
import { CommandError } from '../sql.js';

// Only trusted adapter configuration supplies the public keys. Neither pin is read from the request.
export interface MessageKeySource {
  messageKeys?: (sender: MessageSender) => MessagePins;
}

export function checkMessage(
  identity: RequestIdentity,
  intent: MessageIntent,
  source?: MessageKeySource,
) {
  if (identity.scope !== 'tenant' || !identity.tenantId || !source?.messageKeys)
    throw new CommandError('permission_denied', 'message keys required');
  const sender = { tenantId: identity.tenantId, principalId: identity.principalId };
  try {
    verifySealedMessage(sender, intent, source.messageKeys(sender));
  } catch {
    throw new CommandError('validation_failed', 'invalid encrypted message');
  }
}
