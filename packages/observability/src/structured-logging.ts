import type { StructuredLogEvent, StructuredLoggingPort } from '@agentdb/application';
import { redactLogAttributes, redactString } from './redaction.js';

export interface StructuredLoggerOptions {
  readonly service: string;
  readonly version: string;
  readonly write?: (line: string) => void;
}

interface StructuredLogRecord {
  readonly timestamp: string;
  readonly level: StructuredLogEvent['level'];
  readonly message: string;
  readonly service: string;
  readonly version: string;
  readonly operation: string;
  readonly outcome: StructuredLogEvent['outcome'];
  readonly requestId?: string;
  readonly correlationId?: string;
  readonly durationMs?: number;
  readonly attributes?: Record<string, string | number | boolean>;
}

export function createStructuredLogger(options: StructuredLoggerOptions): StructuredLoggingPort {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  return {
    capability: 'structured-logging',
    log(event) {
      const attributes = redactLogAttributes(event.attributes);
      const record = {
        timestamp: new Date().toISOString(),
        level: event.level,
        message: redactString(event.message),
        service: options.service,
        version: options.version,
        operation: redactString(event.operation),
        outcome: event.outcome,
        ...(event.requestId ? { requestId: redactString(event.requestId) } : {}),
        ...(event.correlationId ? { correlationId: redactString(event.correlationId) } : {}),
        ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
        ...(attributes ? { attributes } : {}),
      } satisfies StructuredLogRecord;
      write(JSON.stringify(record));
    },
  };
}

export type { StructuredLogRecord };
