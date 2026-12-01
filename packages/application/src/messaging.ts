import type { RequestIdentity, MessageIntent, MessageTask, MessagePage } from '@agentdb/contracts';
export interface ApiMessagingPort {
  readonly capability: 'api-messaging';
  accept(identity: RequestIdentity, intent: MessageIntent): Promise<MessageTask>;
  get(identity: RequestIdentity, recipientId: string, taskId: string): Promise<MessageTask>;
  list(
    identity: RequestIdentity,
    recipientId: string,
    limit: number,
    after?: string,
  ): Promise<MessagePage>;
  cancel(
    identity: RequestIdentity,
    recipientId: string,
    taskId: string,
    messageId: string,
  ): Promise<MessageTask>;
}
