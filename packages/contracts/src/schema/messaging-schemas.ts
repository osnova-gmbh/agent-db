import { MESSAGE_SUITE } from '../sealed-message.js';
import { ref, responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';
const id = {
  type: 'string',
  minLength: 1,
  maxLength: 256,
  pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]*$',
};
export const MESSAGING_SCHEMAS: ContractSchemaRegistry = {
  MessageIntent: strictRequest(
    {
      recipientId: id,
      messageId: id,
      operation: id,
      input: strictRequest(
        {
          suite: { type: 'string', enum: [MESSAGE_SUITE] },
          recipientKey: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
          kem: { type: 'string', pattern: '^[A-Za-z0-9_-]{1494}$' },
          ciphertext: { type: 'string', pattern: '^[A-Za-z0-9_-]+$' },
          tag: { type: 'string', pattern: '^[A-Za-z0-9_-]{22}$' },
          signature: { type: 'string', pattern: '^[A-Za-z0-9_-]{4412}$' },
        },
        ['suite', 'recipientKey', 'kem', 'ciphertext', 'tag', 'signature'],
      ),
      contextId: id,
      taskId: id,
      expiresAt: { type: 'string', format: 'date-time' },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
    ['recipientId', 'messageId', 'operation', 'input', 'expiresAt'],
  ),
  MessageTask: responseObject(
    {
      taskId: id,
      contextId: id,
      state: {
        type: 'string',
        enum: ['queued', 'running', 'waiting', 'completed', 'failed', 'cancelled'],
      },
      version: { type: 'integer', minimum: 1 },
      nativeWorkId: id,
      result: { type: 'object', additionalProperties: true, maxProperties: 256 },
      reason: id,
    },
    ['taskId', 'contextId', 'state', 'version'],
  ),
  MessagePage: responseObject(
    {
      totalSize: { type: 'integer', minimum: 0 },
      tasks: { type: 'array', items: ref('MessageTask'), maxItems: 1000 },
      nextCursor: id,
    },
    ['tasks', 'totalSize'],
  ),
  CancelMessageRequest: strictRequest({ recipientId: id, messageId: id }, [
    'recipientId',
    'messageId',
  ]),
};
