export type StructuredLogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Attribute values safe to emit in structured logs. Secrets and bodies are excluded by type. */
export type StructuredLogValue = string | number | boolean;

export interface StructuredLogAttributes {
  readonly [key: string]: StructuredLogValue;
}

export interface StructuredLogEvent {
  readonly level: StructuredLogLevel;
  readonly message: string;
  readonly service: string;
  readonly operation: string;
  readonly outcome: 'success' | 'failure';
  readonly durationMs?: number;
  readonly requestId?: string;
  readonly correlationId?: string;
  readonly attributes?: StructuredLogAttributes;
}

/** Emits redacted structured logs suitable for production operation. */
export interface StructuredLoggingPort {
  readonly capability: 'structured-logging';
  log(event: StructuredLogEvent): void;
}
