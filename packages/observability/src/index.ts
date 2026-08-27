import type { TelemetryPort } from '@agentdb/application';
export function defineTelemetryAdapter(adapter: TelemetryPort): TelemetryPort {
  return adapter;
}
