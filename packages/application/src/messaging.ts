import type { RequestIdentity, MessageIntent, MessageTask, MessagePage } from '@agentdb/contracts';

/**
 * Per-request message context. `traceparent` is supplied by the route (the server span
 * the message is admitted under). The port reports back whether an accept replayed an
 * existing identity and, on get and cancel, the stored traceparent of the task's latest
 * message. The trace context is never part of the intent hash or an authorization decision.
 */
export interface MessageRequestContext {
  traceparent?: string;
  replay?: boolean;
  messageTraceparent?: string;
}

export interface ApiMessagingPort {
  readonly capability: 'api-messaging';
  accept(
    identity: RequestIdentity,
    intent: MessageIntent,
    context?: MessageRequestContext,
  ): Promise<MessageTask>;
  get(
    identity: RequestIdentity,
    recipientId: string,
    taskId: string,
    context?: MessageRequestContext,
  ): Promise<MessageTask>;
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
    context?: MessageRequestContext,
  ): Promise<MessageTask>;
}
