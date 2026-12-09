import { randomBytes } from 'node:crypto';

/** W3C Trace Context version 00 traceparent. All-zero trace or span IDs are invalid. */
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

export interface TraceContext {
  traceId: string;
  spanId: string;
  flags: string;
}

export function parseTraceparent(value: unknown): TraceContext | undefined {
  if (typeof value !== 'string') return undefined;
  const match = TRACEPARENT.exec(value);
  if (!match || /^0+$/.test(match[1]!) || /^0+$/.test(match[2]!)) return undefined;
  return { traceId: match[1]!, spanId: match[2]!, flags: match[3]! };
}

export function formatTraceparent(context: TraceContext): string {
  return `00-${context.traceId}-${context.spanId}-${context.flags}`;
}

export type SpanAttributes = Record<string, string | number | boolean>;

export interface MessageSpan {
  /** The traceparent of this span, handed to the next hop. */
  readonly traceparent: string;
  readonly traceId: string;
  end(attributes?: SpanAttributes, failed?: boolean): void;
}

/** Creates spans; implementations must never throw into the request or delivery path. */
export interface MessageTracer {
  start(name: string, parent: string | undefined, attributes?: SpanAttributes): MessageSpan;
}

function hex(bytes: number): string {
  let value = '';
  while (!value || /^0+$/.test(value)) value = randomBytes(bytes).toString('hex');
  return value;
}

/**
 * Propagation without export: a child keeps the parent's trace ID and sampled flag;
 * a missing or invalid parent starts a new trace.
 */
export const propagatingTracer: MessageTracer = {
  start(_name, parent) {
    const context = parseTraceparent(parent);
    const traceId = context?.traceId ?? hex(16);
    const traceparent = formatTraceparent({
      traceId,
      spanId: hex(8),
      flags: context?.flags ?? '01',
    });
    return { traceparent, traceId, end() {} };
  },
};

/** The trace ID written as a UUID (8-4-4-4-12), the form AgentDB's correlation ID uses. */
export function traceIdAsUuid(traceId: string): string {
  return `${traceId.slice(0, 8)}-${traceId.slice(8, 12)}-${traceId.slice(12, 16)}-${traceId.slice(16, 20)}-${traceId.slice(20)}`;
}
